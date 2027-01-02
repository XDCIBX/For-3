import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, RARITY_HEX, glow, part, toon } from './toon';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { damaskTex, furTex, metalTex, plumeTex, woodTex } from './textures';
import { featherGeo, furRing } from './garments';
import { both, horn, sculpt } from './sculpt';
import { skull } from './undead';
import { DETAIL } from './detail';
import { gemGeo, GOLD, LUX, METAL, RANK, WOOD, gem, halo, type Built } from './equipment';
import { TRADER_ARMS, traderWeapon } from './traderArms';
import { UMBRA_ARMS, umbraWeapon } from './umbraArms';
import { ALCH_ARMS, alchemistWeapon } from './alchemistArms';
import { axeHead, block, edgeWire, forged, lathe, loft, plate, runeLine, tube, wrap, type BladeSpec, type Pt } from './forge';

type V3 = [number, number, number];

const merged = new Map<string, THREE.BufferGeometry>();
/** Несколько геометрий одной (светящиеся детали не склеиваются — меньше отрисовок). */
function mergeG(key: string, list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  key = `${DETAIL.level}|${key}`;
  let g = merged.get(key);
  if (!g) merged.set(key, (g = mergeGeometries(list)));
  return g;
}

/** Резной лик тотема на колоде высотой 0,21: 0 — сова с клювом, 1 — медведь с клыками. Раскраска — в вершинах, лицо к +z. */
function totemFace(i: number): THREE.BufferGeometry {
  const DARK = 0x24160e, BONE = 0xe6d8b8;
  const wood = i ? 0x7a4e2c : 0x93622f;
  return sculpt(`totem|${i}`, () => both([
    { a: [0, -0.052, 0], b: [0, 0.052, 0], r: 0.098, r2: 0.094, k: 0.01 },
    ...(i
      ? [
          // Медведь: круглые уши, тяжёлые брови, широкий нос, пасть с клыками
          { a: [0.066, 0.1, 0.03] as V3, r: 0.03, k: 0.012 },
          { a: [0.066, 0.1, 0.055] as V3, r: 0.016, k: 0.006, cut: true, col: 0xa03428 },
          { a: [0.014, 0.036, 0.1] as V3, b: [0.074, 0.056, 0.07] as V3, r: 0.02, r2: 0.015, k: 0.012 },
          { a: [0.043, 0.02, 0.1] as V3, s: [0.024, 0.015, 0.026] as V3, k: 0.006, cut: true, col: DARK },
          { a: [0.043, 0.018, 0.084] as V3, r: 0.0125, k: 0.003, col: 0xf0c040 },
          { a: [0, -0.012, 0.098] as V3, s: [0.036, 0.026, 0.034] as V3, k: 0.02 },
          { a: [0, 0.002, 0.13] as V3, s: [0.021, 0.013, 0.012] as V3, k: 0.006, col: DARK },
          { a: [0, -0.052, 0.1] as V3, b: [0.046, -0.044, 0.088] as V3, r: 0.0155, r2: 0.011, k: 0.006, cut: true, col: 0x5a1a16 },
          { a: [0.024, -0.04, 0.103] as V3, b: [0.023, -0.064, 0.108] as V3, r: 0.0068, r2: 0.003, k: 0.002, col: BONE },
        ]
      : [
          // Сова: большие круги глаз, крючковатый клюв, крылья-насечки по бокам
          { a: [0.046, 0.026, 0.08] as V3, s: [0.044, 0.044, 0.024] as V3, k: 0.01, col: BONE },
          { a: [0.046, 0.026, 0.107] as V3, s: [0.026, 0.026, 0.022] as V3, k: 0.005, cut: true, col: DARK },
          { a: [0.046, 0.026, 0.088] as V3, r: 0.0145, k: 0.003, col: 0x35c4d4 },
          { a: [0.004, 0.052, 0.1] as V3, b: [0.084, 0.086, 0.058] as V3, r: 0.014, r2: 0.01, k: 0.01 },
          { a: [0, 0.012, 0.102] as V3, b: [0, -0.04, 0.128] as V3, r: 0.02, r2: 0.005, k: 0.008, col: 0xdc9a34 },
          { a: [0.05, -0.062, 0.088] as V3, b: [0.088, -0.05, 0.05] as V3, r: 0.008, k: 0.004, cut: true, col: 0xa03428 },
          { a: [0.05, -0.084, 0.086] as V3, b: [0.086, -0.074, 0.05] as V3, r: 0.008, k: 0.004, cut: true, col: 0xa03428 },
        ]),
  ]), {
    cell: 0.0088, col: wood, uv: 4, ao: 0.9, reach: 0.03,
    bump: (x, y, z) => 0.0016 * Math.sin(Math.atan2(x, z) * 34 + y * 9),
    paint: (c, x, y, z) => {
      if (Math.abs(y + 0.0855) < 0.009 && z < 0.075) c.set(i ? 0x2a8f9c : 0xa03428);
      if (i && Math.abs(x) > 0.055 && z > 0.03 && y < 0.0 && y > -0.03 && Math.sin(y * 420) > 0) c.set(0xd8c8a4);
    },
  });
}

/**
 * Детализированное оружие. Локальная ось +y — вдоль клинка/древка, хват в начале
 * координат. С редкостью растёт отделка: обычное — простая сталь и дерево,
 * редкое — латунь и самоцвет, эпическое — гравировка с сиянием, легендарное —
 * золото и ореол, реликвия — алое пламя.
 */
export function buildWeapon(tpl: string, r: Rarity, out: Built): THREE.Group {
  const rank = RANK[r];
  const w = new THREE.Group();
  const glowCol = RARITY_HEX[r];
  // Сталь слегка окрашена редкостью; полированная, но не зеркальная
  const steelCol = [0xb8bec6, 0xc8d3de, 0xb2bccd, 0xe2e6ea, 0x6a2c2a][rank];
  // Заточенная кромка светлее полотна (у реликвий — раскалённая)
  const edgeCol = rank >= 4 ? 0xff9a6a : 0xf4f7fa;
  const darkSteel = rank >= 4 ? 0x3a1414 : 0x4a4e56;
  // Простой меч воина — с бронзовой гардой и навершием, прочее простое оружие — с железной отделкой
  const trim = rank >= 4 ? 0xc05a2c : rank >= 3 ? LUX[r] : rank >= 1 ? 0xd8b048 : tpl === 'sword' ? 0xa8783e : 0x7c8189;
  const leather = rank >= 4 ? 0x2a0a0e : rank >= 3 ? 0x6a1c1c : 0x4a2e1a;

  const S = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, steelCol, { pos, rot, scale, outline: false, metal: 0.45, rough: 0.38, map: metalTex() }));
  const D = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, darkSteel, { pos, rot, scale, outline: false, metal: 0.85, rough: 0.4 }));
  const T = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, trim, { pos, rot, scale, outline: false, metal: rank >= 1 ? 0.8 : 0.65, rough: rank >= 1 ? 0.3 : 0.42 }));
  const L = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3, col = leather) => add(part(geo, col, { pos, rot, scale, outline: false, rough: 0.82 }));
  const Wd = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3, col = WOOD) => add(part(geo, col, { pos, rot, scale, outline: false, map: woodTex(), rough: 0.8 }));
  const C = (geo: THREE.BufferGeometry, color: number, pos: V3, rot?: V3, scale?: V3, o: { metal?: number; rough?: number } = {}) => add(part(geo, color, { pos, rot, scale, outline: false, ...o }));
  /** Светящаяся деталь (руны, кромки): не склеивается, поэтому их немного. */
  const E = (geo: THREE.BufferGeometry, color: number, pos: V3, rot?: V3, scale?: V3, k = 1) => {
    const m = new THREE.Mesh(geo, toon(color, { emissive: color, emissiveIntensity: k }));
    m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    return add(m);
  };
  function add<T extends THREE.Object3D>(o: T): T {
    w.add(o);
    return o;
  }

  /** Рукоять: обтянута кожей, поверх — спиральная обмотка шнуром, по краям — металлические кольца. */
  const grip = (y0: number, y1: number, rad: number) => {
    L(lathe(`grip|${rad}|${y1 - y0}`, [[rad * 0.9, 0], [rad, (y1 - y0) * 0.15], [rad * 1.06, (y1 - y0) * 0.5], [rad, (y1 - y0) * 0.85], [rad * 0.9, y1 - y0]], 10), [0, y0, 0]);
    L(wrap(rad * 1.05, y0 + 0.01, y1 - 0.01, Math.max(3, Math.round((y1 - y0) / 0.045)), rad * 0.22), [0, 0, 0], undefined, undefined, rank >= 2 ? 0x2a1a10 : 0x3a2414);
    for (const y of [y0, y1]) T(G.cyl(rad * 1.18, rad * 1.18, 0.02, 12), [0, y, 0]);
  };
  /** Навершие: точёный «бублик» с самоцветом в оправе у редких. */
  const pommel = (y: number, rad: number) => {
    T(lathe(`pommel|${rad}`, [[0, -rad * 0.9], [rad * 0.55, -rad * 0.8], [rad, -rad * 0.2], [rad * 0.85, rad * 0.4], [rad * 0.4, rad * 0.75], [0, rad * 0.8]], 14), [0, y, 0]);
    T(G.torus(rad * 0.93, rad * 0.12, Math.PI * 2, 5, 16), [0, y - rad * 0.1, 0], [Math.PI / 2, 0, 0]);
    if (rank >= 1) {
      T(G.torus(rad * 0.42, rad * 0.1, Math.PI * 2, 6, 14), [0, y, rad * 0.62], [0, 0, 0]);
      add(gem(glowCol, rad * 0.36, [0, y, rad * 0.72], out));
    }
  };
  /** Руны вдоль клинка с обеих сторон: у эпических и выше светятся цветом редкости (один меш на строку). */
  const runes = (y0: number, y1: number, n: number, z: number | ((y: number) => number), size = 0.028, x?: (y: number) => number) => {
    if (rank < 2) return;
    E(runeLine(`${tpl}${rank}`, n, y0, y1, size, z, x), glowCol, [0, 0, 0], undefined, undefined, 1.25);
  };
  /** Кованая сталь: сечение и блики — в вершинах; эпическая и выше — с дамасским узором. */
  const F = (geo: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot?: V3, scale?: V3, col = steelCol) =>
    add(part(geo, col, { pos, rot, scale, outline: false, vertexColors: true, metal: 0.55, rough: 0.24, map: rank >= 2 ? damaskTex() : undefined }));
  /** Прямой или изогнутый клинок: ширина сужается к острию, tip — доля длины на схождение. */
  const spec = (y0: number, len: number, wd: number, th: number, o: { taper?: number; tip?: number; leaf?: number; curve?: number; wave?: number; waves?: number; fuller?: [number, number, number]; back?: boolean; kris?: number; bevel?: number } = {}): BladeSpec => {
    const tip = o.tip ?? 0.2;
    const hw = (u: number) => {
      const t = Math.min(1, u / (1 - tip));
      const s0 = Math.max(0, (u - (1 - tip)) / tip);
      return (wd / 2) * (1 - (1 - (o.taper ?? 0.8)) * t) * (1 + (o.leaf ?? 0) * Math.sin(t * Math.PI)) * (1 - Math.pow(s0, 1.55)) * (1 + (o.wave ?? 0) * Math.sin(u * Math.PI * 2 * (o.waves ?? 5)) * (1 - s0));
    };
    return {
      c: (u) => [(o.curve ?? 0) * u * u + (o.kris ?? 0) * Math.sin(u * Math.PI * 5) * (1 - u * 0.6), y0 + u * len],
      wl: hw,
      wr: hw,
      th,
      fuller: o.fuller,
      back: o.back,
      bevel: o.bevel,
      tint: rank >= 4 ? [0.3, 0.08, 0.07] : rank === 3 ? [1.05, 0.72, 0.22] : rank === 2 ? [0.32, 0.3, 0.45] : undefined,
    };
  };
  /** Гарда-крестовина: дужки с утолщёнными концами (шар, трилистник или когти), в середине — муфта с щитком. */
  const quillons = (y: number, L0: number, droop: number, r0: number, end: 'ball' | 'trefoil' | 'claw', depth = 0.078) => {
    for (const s of [-1, 1]) {
      T(tube(`quill${s}|${L0}|${droop}`, [[0, 0, 0], [s * L0 * 0.35, droop * 0.05, 0], [s * L0 * 0.72, droop * 0.35, 0], [s * L0, droop, 0]], r0, r0 * 0.7, 8, 14, 0.85), [0, y, 0]);
      const [ex, ey] = [s * L0, y + droop];
      if (end === 'ball') {
        T(G.sphere(r0 * 1.12, 10, 8), [ex, ey, 0]);
        T(G.torus(r0 * 0.78, r0 * 0.22, Math.PI * 2, 5, 12), [ex - s * r0 * 1.05, ey - droop * 0.1, 0], [0, Math.PI / 2, 0]);
      } else if (end === 'trefoil') {
        for (const [dx, dy] of [[0.95, 0], [0.1, 0.95], [0.1, -0.95]]) T(G.sphere(r0 * 0.8, 9, 7), [ex + s * dx * r0, ey + dy * r0, 0], undefined, [1, 1, 0.8]);
        T(G.sphere(r0 * 0.6, 8, 6), [ex, ey, 0]);
      } else {
        T(tube(`quillclaw${s}`, [[0, 0, 0], [s * 0.05, 0.02, 0], [s * 0.075, 0.075, 0], [s * 0.05, 0.13, 0]], r0 * 0.95, 0.004, 7, 12, 0.8), [ex, ey, 0]);
        T(tube(`quillclawb${s}`, [[0, 0, 0], [s * 0.035, -0.02, 0], [s * 0.045, -0.06, 0]], r0 * 0.75, 0.004, 7, 8, 0.8), [ex, ey, 0]);
      }
    }
    T(block(0.09, 0.085, depth, 0.014), [0, y, 0]);
    for (const z of [-1, 1]) {
      T(G.torus(0.027, 0.0065, Math.PI * 2, 5, 16), [0, y, z * depth * 0.5]);
      if (rank === 0) D(G.sphere(0.018, 8, 6), [0, y, z * depth * 0.5], undefined, [1, 1, 0.5]);
      else add(gem(glowCol, 0.026, [0, y, z * depth * 0.53], out));
    }
  };


  if (TRADER_ARMS.includes(tpl)) traderWeapon(tpl, r, w, out, glowCol);
  else if (UMBRA_ARMS.includes(tpl)) umbraWeapon(tpl, r, w, out);
  else if (ALCH_ARMS.includes(tpl)) alchemistWeapon(tpl, r, w, out);
  else switch (tpl) {
    case 'sword': {
      const len = 0.9 + rank * 0.07;
      const wd = 0.125 + rank * 0.009;
      grip(-0.11, 0.09, 0.038);
      pommel(-0.16, 0.06);
      quillons(0.13, 0.19 + rank * 0.008, rank >= 3 ? 0.05 : rank === 2 ? -0.045 : rank === 1 ? 0.03 : 0.0, rank >= 3 ? 0.03 : 0.026, rank >= 3 ? 'claw' : rank >= 1 ? 'trefoil' : 'ball');
      // Клинок: дол до середины, у реликвии — волнистый пламенеющий, у легендарного — золочёный дол
      const o = spec(0.165, len, wd, 0.042, { taper: 0.78, tip: 0.2, fuller: [0.05, rank >= 2 ? 0.72 : 0.62, rank >= 2 ? 0.05 : 0.032], wave: rank >= 4 ? 0.13 : 0, waves: 6 });
      F(forged(`sword${rank}`, o));
      runes(0.27, 0.165 + len * 0.68, 5, 0.0098, 0.034);
      if (rank >= 4) E(edgeWire('sword4', o, 'LR', 0.007), 0xff6a2a, [0, 0, 0], undefined, undefined, 1.3);
      // Лангеты: накладки гарды заходят на клинок
      for (const z of [-1, 1]) T(plate('swordlanget2', [[-0.03, 0], [0.03, 0], [0.018, 0.05], [0, 0.095], [-0.018, 0.05]], 0.01, 0.003), [0, 0.165, z * 0.02]);
      if (rank >= 3) add(halo(glowCol, 0.13, [0, 0.24 + len * 0.45, 0], out, 0.14));
      break;
    }
    case 'axe': {
      Wd(lathe('axehaft2', [[0, -0.21], [0.036, -0.2], [0.044, -0.15], [0.038, 0.1], [0.036, 0.35], [0.041, 0.62], [0.04, 0.88], [0.034, 0.93], [0, 0.94]], 12), [0, 0, 0]);
      grip(-0.14, 0.12, 0.046);
      D(lathe('axecap', [[0, -0.27], [0.03, -0.27], [0.05, -0.22], [0.048, -0.18], [0.04, -0.17]], 14), [0, 0, 0]);
      T(G.torus(0.046, 0.009, Math.PI * 2, 5, 16), [0, -0.185, 0], [Math.PI / 2, 0, 0]);
      // Лангеты — стальные полосы, держащие топорище, на заклёпках
      for (const s of [-1, 1]) {
        D(plate('axelang', [[-0.018, 0], [0.018, 0], [0.018, 0.28], [-0.018, 0.28], [-0.018, 0.04]], 0.012, 0.003), [0, 0.36, s * 0.041]);
        for (const y of [0.4, 0.5]) T(G.sphere(0.011, 7, 5), [0, y, s * 0.05]);
      }
      // Бородовидная голова: щёки сходятся к широкому светлому спуску
      const bit = (k: number, beard: number) => axeHead(`${k}|${beard}`, 0.02, (v) => 0.05 + k * (0.34 - 0.055 * v * v), (u) => 0.655 - beard * Math.pow(u, 1.7), (u) => 0.795 + 0.16 * Math.pow(u, 1.9), 0.082);
      const kw = rank === 0 ? 0.92 : 1;
      F(bit(kw, rank === 0 ? 0.17 : 0.22), [0, 0, 0]);
      const knot = (sy: number) => {
        // Плетёный узел на щеке: у эпических светится, у редких — латунь
        const g = tube('axeknot2', Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * Math.PI * 2; return [0.175 + (Math.sin(t) + 2 * Math.sin(2 * t)) * 0.0185, 0.727 + (Math.cos(t) - 2 * Math.cos(2 * t)) * 0.0185, 0] as V3; }), 0.0062, 0.0062, 5, 60);
        for (const z of [-1, 1]) (rank >= 2 ? (a0: THREE.BufferGeometry, b0: V3, c0: V3) => E(a0, glowCol, b0, c0, undefined, 1.2) : T)(g, [0, 0, z * 0.0255], [0, sy, 0]);
      };
      if (rank >= 1) knot(0);
      if (rank >= 2) {
        // Двойная секира
        F(bit(kw, 0.22), [0, 0, 0], [0, Math.PI, 0]);
        knot(Math.PI);
      } else if (rank >= 1) {
        // Клевец на обухе
        S(tube('axespike2', [[-0.03, 0.72, 0], [-0.12, 0.735, 0], [-0.23, 0.7, 0]], 0.05, 0.004, 5, 8, 0.7), [0, 0, 0]);
      } else D(block(0.05, 0.1, 0.07, 0.012), [-0.06, 0.725, 0]);
      // Обух-втулка: бандажи и заклёпки
      D(lathe('axeeye', [[0.044, 0.62], [0.058, 0.635], [0.06, 0.72], [0.058, 0.815], [0.044, 0.83]], 14), [0, 0, 0]);
      for (const y of [0.64, 0.81]) T(G.torus(0.057, 0.0095, Math.PI * 2, 5, 18), [0, y, 0], [Math.PI / 2, 0, 0]);
      T(lathe('axefin', [[0.036, 0.92], [0.045, 0.935], [0.03, 0.965], [0.018, 1.0], [0, rank >= 2 ? 1.1 : 1.03]], 12), [0, 0, 0]);
      if (rank >= 4) for (const s of [0, Math.PI]) E(tube('axehot', [[0.337, 0.45, 0], [0.383, 0.6, 0], [0.39, 0.7, 0], [0.383, 0.8, 0], [0.337, 0.94, 0]], 0.008, 0.008, 5, 18), 0xff6a2a, [0, 0, 0], [0, s, 0], undefined, 1.3);
      if (rank >= 3) add(halo(glowCol, 0.176, [0.2, 0.72, 0], out, 0.14));
      break;
    }
    case 'hammer': {
      Wd(lathe('hamhaft', [[0.04, -0.2], [0.046, -0.1], [0.044, 0.5], [0.04, 0.72]], 12), [0, 0, 0]);
      grip(-0.12, 0.14, 0.048);
      T(lathe('hamcap2', [[0, -0.28], [0.03, -0.275], [0.052, -0.255], [0.06, -0.225], [0.05, -0.19], [0.04, -0.185]], 16), [0, 0, 0]);
      for (const y of [0.42, 0.52]) T(G.torus(0.046, 0.0095, Math.PI * 2, 5, 16), [0, y, 0], [Math.PI / 2, 0, 0]);
      // Лангеты от бойка по древку
      for (const z of [-1, 1]) {
        D(plate('hamlang', [[-0.024, 0], [0, -0.06], [0.024, 0], [0.024, 0.2], [-0.024, 0.2]], 0.012, 0.003), [0, 0.55, z * 0.045]);
        for (const y of [0.57, 0.65]) T(G.sphere(0.012, 7, 5), [0, y, z * 0.053]);
      }
      // Боёк: брус с выбранными боками, восьмигранные шеи и выпуклые ударные площадки
      D(block(0.26, 0.22, 0.22, 0.035), [0, 0.82, 0]);
      for (const s of [-1, 1]) {
        S(lathe('hamneck', [[0.1, 0], [0.125, 0.02], [0.13, 0.04], [0.105, 0.075], [0.112, 0.1]], 8), [s * 0.11, 0.82, 0], [0, Math.PI / 8, -s * Math.PI / 2]);
        S(lathe('hamface2', [[0.112, 0], [0.128, 0.012], [0.13, 0.04], [0.11, 0.062], [0.06, 0.072], [0, 0.075]], 8), [s * 0.205, 0.82, 0], [0, Math.PI / 8, -s * Math.PI / 2]);
        T(G.torus(0.121, 0.012, Math.PI * 2, 5, 24), [s * 0.205, 0.82, 0], [0, Math.PI / 2, 0]);
        for (const z of [-1, 1]) T(plate('hambrace', [[-0.012, -0.1], [0.012, -0.1], [0.012, 0.1], [-0.012, 0.1]], 0.012, 0.003), [s * 0.1, 0.82, z * 0.113]);
        for (const y of [-1, 1]) for (const z of [-1, 1]) T(G.sphere(0.013, 7, 5), [s * 0.1, 0.82 + y * 0.075, z * 0.122]);
      }
      // Клеймо на боку: наковальня-узел в ромбе; у эпических — светящаяся руна
      for (const z of [-1, 1]) {
        T(plate('hamlozenge', [[0, -0.078], [0.068, 0], [0, 0.078], [-0.068, 0]], 0.012, 0.004, [[[0, -0.055], [-0.047, 0], [0, 0.055], [0.047, 0]]]), [0, 0.82, z * 0.111]);
        if (rank < 2) T(G.sphere(0.02, 8, 6), [0, 0.82, z * 0.112], undefined, [1, 1, 0.5]);
      }
      if (rank >= 2) E(runeLine(`ham${rank}`, 1, 0.78, 0.86, 0.034, 0.1165), glowCol, [0, 0, 0], undefined, undefined, 1.4);
      T(lathe('hamtop', [[0.05, 0.925], [0.055, 0.935], [0.035, 0.955], [0.02, 0.96], [0, 0.965]], 12), [0, 0, 0]);
      if (rank >= 1) S(lathe('hamspike', [[0.036, 0.95], [0.028, 1.0], [0.012, 1.09], [0, 1.15]], 8), [0, 0, 0]);
      if (rank >= 3) {
        for (const s of [-1, 1]) add(gem(0x7ae0ff, 0.05, [s * 0.305, 0.82, 0], out));
        add(halo(0x7ae0ff, 0.24, [0, 0.82, 0], out, 0.14));
      }
      break;
    }
    case 'staff': {
      // Узловатое древко из живого дерева
      const shaft: [number, number, number][] = rank === 0
        ? [[0, -0.22, 0], [0.025, 0.1, 0.01], [-0.02, 0.4, -0.015], [0.03, 0.7, 0.012], [-0.018, 1.0, -0.01], [0.012, 1.2, 0.006], [0, 1.28, 0]]
        : [[0, -0.2, 0], [0.01, 0.2, 0.005], [-0.008, 0.6, -0.006], [0.012, 1.0, 0.004], [0, 1.28, 0]];
      Wd(tube(rank === 0 ? 'staffgnarl' : 'staffshaft', shaft, 0.05, 0.034, 9, 30), [0, 0, 0]);
      // Свитые по древку корни-волокна
      if (rank === 0) for (const k of [0, 1]) Wd(tube(`staffvine${k}`, Array.from({ length: 9 }, (_, i) => { const y = 0.6 + i * 0.08; const a = i * 0.9 + k * Math.PI; return [Math.cos(a) * 0.045, y, Math.sin(a) * 0.045] as [number, number, number]; }), 0.016, 0.01, 5, 30), [0, 0, 0]);
      for (const y of [0.35, 0.8]) Wd(G.sphere(0.045, 8, 6), [0.01, y, 0], undefined, [1, 0.7, 1]);
      D(lathe('stafffoot', [[0, -0.32], [0.03, -0.3], [0.05, -0.22], [0.048, -0.18]], 10), [0, 0, 0]);
      if (rank > 0) for (let i = 0; i < 3; i++) T(G.torus(0.046, 0.012, Math.PI * 2, 5, 14), [0, 0.15 + i * 0.36, 0], [Math.PI / 2, 0, 0]);
      // Три ветви сплетаются в корону, держащую кристалл
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        Wd(tube(`staffbranch${i}`, [[c * 0.02, 1.22, s * 0.02], [c * 0.11, 1.34, s * 0.11], [c * 0.13, 1.48, s * 0.13], [c * 0.05, 1.6, s * 0.05]], 0.026, 0.01, 6, 16), [0, 0, 0]);
      }
      const cc = rank === 0 ? 0x7fd8ff : glowCol;
      // Простой посох держит голубой шар в узловатых ветвях, редкие и выше — гранёный кристалл
      const crystal = rank === 0
        ? new THREE.Mesh(G.sphere(0.12, 16, 12), toon(0xa8e8ff, { emissive: 0x4ab8f0, emissiveIntensity: 0.9, rough: 0.05, metal: 0.1 }))
        : new THREE.Mesh(gemGeo(0.1), toon(cc, { emissive: cc, emissiveIntensity: 1.1, rough: 0.1 }));
      crystal.position.y = 1.43;
      if (rank > 0) crystal.scale.set(0.75, 1.5, 0.75);
      out.glow.push(crystal);
      add(crystal);
      add(halo(cc, 0.192, [0, 1.43, 0], out, 0.14));
      // Подвески на шнурках
      for (const sx of [-1, 1]) {
        C(G.cyl(0.005, 0.005, 0.2, 3), 0x3a2414, [sx * 0.08, 1.17, 0]);
        T(G.cone(0.025, 0.06, 6), [sx * 0.08, 1.05, 0], [Math.PI, 0, 0]);
      }
      if (rank > 0) {
        const runeRing = new THREE.Mesh(G.torus(0.21, 0.012, Math.PI * 2, 4, 24), glow(glowCol, 0.7, false));
        runeRing.rotation.x = Math.PI / 2 - 0.3;
        runeRing.position.y = 1.43;
        runeRing.userData.anim = true;
        out.spin.push(runeRing);
        add(runeRing);
      }
      if (rank >= 2) {
        const orbit = new THREE.Group();
        orbit.userData.anim = true;
        const n = rank >= 3 ? 4 : 2;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          orbit.add(gem(glowCol, 0.035, [Math.cos(a) * 0.26, 0, Math.sin(a) * 0.26]));
        }
        orbit.position.y = 1.43;
        out.spin.push(orbit);
        add(orbit);
      }
      break;
    }
    case 'wand': {
      grip(-0.14, 0.12, 0.034);
      T(lathe('wandcap', [[0, -0.2], [0.03, -0.19], [0.04, -0.16], [0.036, -0.14]], 10), [0, 0, 0]);
      // Резная кость с кольцами и золотой филигранью
      C(lathe('wandbone', [[0.03, 0.12], [0.026, 0.25], [0.03, 0.3], [0.022, 0.42], [0.026, 0.48], [0.018, 0.6], [0.022, 0.64]], 14), [0xe8dcc0, 0x6a4a34, 0x2e2438, 0xf4ead0, 0x2a1014][rank], [0, 0, 0], undefined, undefined, { rough: 0.45 });
      T(wrap(0.03, 0.14, 0.6, 3, 0.0065), [0, 0, 0]);
      // Венец из листьев держит звезду, под ним — бусины и камень в рукояти
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        T(tube(`wandleaf${i}`, [[Math.cos(a) * 0.018, 0.59, Math.sin(a) * 0.018], [Math.cos(a) * 0.05, 0.625, Math.sin(a) * 0.05], [Math.cos(a) * 0.052, 0.665, Math.sin(a) * 0.052], [Math.cos(a) * 0.072, 0.7, Math.sin(a) * 0.072]], 0.011, 0.003, 6, 12, 1.8), [0, 0, 0]);
      }
      T(lathe('wandneck', [[0.024, 0.575], [0.036, 0.59], [0.036, 0.602], [0.022, 0.615]], 14), [0, 0, 0]);
      T(lathe('wandring', [[0.036, 0.115], [0.046, 0.13], [0.042, 0.15], [0.03, 0.17]], 14), [0, 0, 0]);
      if (rank >= 1) for (const z of [-1, 1]) add(gem(glowCol, 0.018, [0, 0.135, z * 0.046], out));
      for (const y of [0.3, 0.48]) T(G.torus(0.031, 0.007, Math.PI * 2, 4, 12), [0, y, 0], [Math.PI / 2, 0, 0]);
      const sc = rank === 0 ? 0xffe14a : glowCol;
      const star = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const c = new THREE.Mesh(G.cone(0.032, 0.1, 4), toon(sc, { emissive: sc, emissiveIntensity: 0.9 }));
        c.position.set(Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0);
        c.rotation.z = -a;
        star.add(c);
      }
      star.add(new THREE.Mesh(G.ico(0.035, 1), toon(0xffffff, { emissive: sc, emissiveIntensity: 1 })));
      star.position.y = 0.7;
      star.rotation.x = Math.PI / 2;
      star.userData.anim = true;
      star.userData.spinAxis = 'z';
      out.spin.push(star);
      add(star);
      add(halo(sc, 0.104, [0, 0.7, 0], out, 0.14));
      break;
    }
    case 'orb': {
      grip(-0.12, 0.14, 0.04);
      T(lathe('orbbase', [[0.04, 0.14], [0.06, 0.18], [0.05, 0.22], [0.035, 0.26]], 12), [0, 0, 0]);
      // Когти-держатели, обхватывающие сферу
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const c = Math.cos(a);
        const s = Math.sin(a);
        T(tube(`orbclaw${i}`, [[c * 0.03, 0.25, s * 0.03], [c * 0.14, 0.32, s * 0.14], [c * 0.16, 0.43, s * 0.16], [c * 0.09, 0.53, s * 0.09]], 0.018, 0.006, 6, 14), [0, 0, 0]);
      }
      const oc = rank === 0 ? 0x9ad8ff : glowCol;
      const orb = new THREE.Mesh(G.sphere(0.14, 20, 14), toon(oc, { emissive: oc, emissiveIntensity: 0.6, transparent: true, opacity: 0.8, rough: 0.05 }));
      orb.position.y = 0.42;
      out.glow.push(orb);
      add(orb);
      add(E(G.ico(0.06, 1), 0xffffff, [0, 0.42, 0], undefined, undefined, 1.4));
      add(halo(oc, 0.208, [0, 0.42, 0], out, 0.14));
      const rings = new THREE.Group();
      rings.userData.anim = true;
      for (let i = 0; i <= Math.min(2, rank); i++) {
        const ring = new THREE.Mesh(G.torus(0.21 + i * 0.04, 0.008, Math.PI * 2, 4, 32), toon(GOLD, { metal: 0.95, rough: 0.3 }));
        ring.rotation.set(Math.PI / 2 + i * 0.7, i * 0.9, 0);
        rings.add(ring);
      }
      rings.position.y = 0.42;
      out.spin.push(rings);
      add(rings);
      break;
    }
    case 'bow':
    case 'recurve': {
      const rec = tpl === 'recurve';
      const H = rec ? 0.5 : 0.6;
      const limbCol = rank === 0 ? WOOD : rank === 1 ? 0x6a4428 : rank >= 4 ? 0x5a1418 : 0x3a2a24;
      const lg = new THREE.Group();
      // Плечо лука: толстое у рукояти, тонкое к концам; у рогатого — загнутые концы
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        const y = -H + (i / 10) * 2 * H;
        const k = Math.abs(y) / H;
        let x = 0.12 * (1 - k * k);
        if (rec && k > 0.75) x -= (k - 0.75) * 0.5;
        pts.push([x, y, 0]);
      }
      const half = (s: number): [number, number, number][] => pts.filter((p) => p[1] * s >= -0.001).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
      for (const s of [-1, 1]) {
        const m = part(tube(`bowlimb|${rec}|${s}`, half(s), 0.034, 0.013, 8, 20, 0.6), limbCol, { outline: false, map: rank <= 1 ? woodTex() : undefined, rough: rank <= 1 ? 0.75 : 0.4, metal: rank >= 2 ? 0.5 : 0 });
        lg.add(m);
        // Накладки-наконечники и тетивные выемки
        const tip = half(s)[half(s).length - 1];
        lg.add(part(tube(`bownock|${s}`, [[0, -s * 0.03, 0], [0.004, s * 0.02, 0], [0.024, s * 0.055, 0], [0.05, s * 0.062, 0]], 0.019, 0.006, 7, 12), rank >= 1 ? trim : 0xe8dcc0, { pos: [tip[0], tip[1], 0], outline: false, metal: rank >= 1 ? 0.9 : 0 }));
// Шёлковая обмотка пучками и накладка-лоза по спинке плеча
        const PX = (y: number) => { const q = Math.abs(y) / H; return 0.12 * (1 - q * q) - (rec && q > 0.75 ? (q - 0.75) * 0.5 : 0); };
        const ang = (y: number) => Math.atan2(PX(y + 0.01) - PX(y - 0.01), 0.02);
        for (const q of [0.34, 0.62, 0.86]) for (let j = -1; j <= 1; j++) {
          const y = s * (H * q + j * 0.014);
          lg.add(part(G.torus((0.034 - 0.021 * q) * 1.02, 0.0055, Math.PI * 2, 5, 12), j ? (rank >= 1 ? trim : 0xb89a68) : [0x8a3a2a, 0x2f5c9a, 0x6a3ab0, 0xb02a1c, 0x1a0a0c][rank], { pos: [PX(y), y, 0], rot: [Math.PI / 2, 0, -ang(y)], scale: [1, 0.72, 1], outline: false, metal: j && rank >= 1 ? 0.8 : 0, rough: 0.45 }));
        }
        if (rank >= 1) lg.add(part(tube(`bowvine|${rec}|${s}`, Array.from({ length: 13 }, (_, i) => { const u = i / 12; const y = s * H * (0.24 + u * 0.56); return [PX(y) + 0.034 - 0.02 * u, y, Math.sin(u * Math.PI * 4) * 0.012] as V3; }), 0.0065, 0.003, 5, 40), trim, { outline: false, metal: 0.85, rough: 0.28 }));
        if (rank >= 2) {
          // Боевые лезвия на плечах: растут из спинки и прижаты к ней
          const bl: BladeSpec = { c: (u) => { const y = s * H * (0.3 + u * 0.48); return [PX(y) + 0.022 + 0.045 * Math.sin(Math.pow(u, 0.7) * Math.PI) * (1 - u * 0.3) + 0.03 * u, y]; }, wl: (u) => 0.02 * (1 - Math.pow(u, 2)), wr: (u) => 0.022 * (1 - Math.pow(u, 2)), th: 0.022, bevel: 0.4, segs: 16 };
          lg.add(part(forged(`bowblade|${rec}|${s}`, bl), steelCol, { outline: false, vertexColors: true, metal: 0.55, rough: 0.24 }));
        }
      }
      const tipX = pts[0][0];
      const str = new THREE.Mesh(G.cyl(0.005, 0.005, H * 2 + 0.02, 4), rank >= 3 ? glow(rank >= 4 ? 0xff6a5a : 0xfff0a0, 1, false) : toon(0xf5f0e0));
      str.position.x = tipX;
      // Тетиву натягивает рука лучника (heroes.ts): не склеиваем и помечаем концы
      str.name = 'bowstring';
      str.userData.noBake = true;
      str.userData.tips = [tipX, H];
      lg.add(str);
      // Рукоять: кожа с обмоткой, полочка для стрелы, латунные кольца
      lg.add(part(G.cyl(0.042, 0.042, 0.22, 10), leather, { pos: [0.12, 0, 0], outline: false, rough: 0.85 }));
      const wr = part(wrap(0.044, -0.1, 0.1, 6, 0.008), 0x2a1a10, { pos: [0.12, 0, 0], outline: false });
      lg.add(wr);
      for (const y of [-0.11, 0.11]) lg.add(part(G.torus(0.044, 0.01, Math.PI * 2, 4, 12), trim, { pos: [0.12, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9 }));
      lg.add(part(G.box(0.04, 0.025, 0.03), 0xe8dcc0, { pos: [0.165, 0.12, 0], outline: false }));
      if (rank >= 1) lg.add(gem(glowCol, 0.03, [0.165, 0, 0], out));
      if (rank >= 3) lg.add(halo(glowCol, 0.144, [0.12, 0, 0], out, 0.14));
      lg.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      add(lg);
      break;
    }
    case 'crossbow': {
      // Ложа в профиль [вперёд, вверх]: рука обхватывает узкую шейку в начале координат,
      // приклад уходит назад вдоль предплечья, цевьё — вперёд к дуге
      Wd(loft('xbowstock3', [[-0.45, -0.06, 0.05, 0.13], [-0.43, -0.056, 0.076, 0.16], [-0.33, -0.044, 0.078, 0.135], [-0.2, -0.018, 0.066, 0.092], [-0.08, 0.0, 0.056, 0.07], [0.04, 0.002, 0.06, 0.078], [0.12, 0.0, 0.078, 0.084], [0.4, 0.004, 0.076, 0.07], [0.57, 0.004, 0.07, 0.066], [0.6, 0.004, 0.05, 0.045]], 16), [0, 0, 0], [-Math.PI / 2, 0, Math.PI], undefined, [0x84552f, 0x5a3a24, 0x3e3030, 0x74301e, 0x2a1618][rank]);
      // Костяная и латунная инкрустация по бокам ложи
      for (const s of [-1, 1]) {
        T(tube('xbowinlay', [[0, 0.0, 0.14], [0, 0.018, 0.2], [0, -0.012, 0.27], [0, 0.018, 0.34], [0, -0.01, 0.41], [0, 0.008, 0.47]], 0.0045, 0.003, 5, 30), [s * 0.0385, 0, 0]);
        T(plate('xbowlozenge', [[0, -0.03], [0.02, 0], [0, 0.03], [-0.02, 0]], 0.008, 0.002), [s * 0.038, -0.045, -0.34], [0, Math.PI / 2, 0]);
      }
      // Затыльник приклада и направляющая с замком
      D(G.box(0.074, 0.15, 0.02), [0, -0.05, -0.44], [0.25, 0, 0]);
      D(G.box(0.03, 0.03, 0.56), [0, 0.05, 0.31]);
      T(G.box(0.05, 0.02, 0.06), [0, 0.06, 0.07]);
      // Дуга: сужающиеся плечи из стали у переднего конца ложи
      const prod: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const x = -0.36 + (i / 8) * 0.72;
        prod.push([x, 0, 0.6 - 0.12 * (x / 0.36) ** 2]);
      }
      S(tube('xbowprod', prod, 0.022, 0.022, 7, 20, 0.6), [0, 0.02, 0]);
      T(G.box(0.09, 0.07, 0.05), [0, 0.02, 0.59]);
      for (const s of [-1, 1]) T(G.sphere(0.02, 6, 4), [s * 0.36, 0.02, 0.48]);
      // Тетива взведена: от концов дуги к замку
      for (const s of [-1, 1]) C(tube(`xbowstr${s}`, [[s * 0.355, 0.05, 0.48], [0, 0.065, 0.08]], 0.004, 0.004, 3, 1), 0xf5f0e0, [0, 0, 0]);
      // Заряженный болт с оперением
      C(G.cyl(0.011, 0.011, 0.5, 5), 0xc9a36a, [0, 0.085, 0.34], [Math.PI / 2, 0, 0]);
      S(G.cone(0.025, 0.07, 4), [0, 0.085, 0.62], [Math.PI / 2, 0, 0]);
      for (const a of [0, Math.PI / 2]) C(G.box(0.002, 0.05, 0.08), rank >= 2 ? glowCol : 0xe94b3c, [0, 0.085, 0.14], [0, 0, a]);
      // Стремя впереди, длинный спусковой рычаг под шейкой — под пальцами
      D(G.torus(0.065, 0.012, Math.PI * 2, 4, 14), [0, 0.02, 0.68], [Math.PI / 2, 0, 0]);
      D(G.box(0.014, 0.012, 0.2), [0, -0.055, -0.04], [-0.2, 0, 0]);
      // У редких — ворот на прикладе, прицельная трубка и камень в ложе
      if (rank >= 1) for (const s of [-1, 1]) T(G.cyl(0.025, 0.025, 0.04, 10), [s * 0.06, -0.02, -0.3], [0, 0, Math.PI / 2]);
      if (rank >= 2) {
        D(G.cyl(0.018, 0.018, 0.14, 10), [0, 0.12, 0.3], [Math.PI / 2, 0, 0]);
        for (const z of [0.25, 0.35]) D(G.box(0.012, 0.03, 0.012), [0, 0.1, z]);
        add(gem(glowCol, 0.028, [0.036, -0.06, -0.3], out));
      }
      if (rank >= 3) add(halo(glowCol, 0.16, [0, 0, 0.3], out, 0.14));
      break;
    }
    case 'glaives': {
      // Клинок-полумесяц: длинный серповидный клинок и короткая дужка, прикрывающая кисть
      grip(-0.12, 0.12, 0.034);
      const ec = rank >= 1 ? glowCol : 0x6a9aff;
      const main: BladeSpec = {
        c: (u) => [0.01 + 0.13 * Math.sin(Math.min(1, u * 1.05) * Math.PI * 0.86), 0.13 + u * 0.88],
        wl: (u) => 0.05 * (1 - Math.pow(u, 2.2)) * (1 + 0.25 * Math.sin(u * Math.PI)),
        wr: (u) => 0.062 * (1 - Math.pow(u, 2.4)) * (0.75 + 0.55 * Math.sin(Math.min(1, u * 1.3) * Math.PI)),
        th: 0.036, back: true, bevel: 0.45, fuller: [0.06, 0.6, 0.026],
        tint: rank >= 4 ? [0.3, 0.08, 0.07] : rank === 3 ? [1.05, 0.72, 0.22] : [0.3, 0.36, 0.5],
      };
      const hook: BladeSpec = {
        c: (u) => { const a = 1.25 + u * 1.75; return [-0.1 + Math.cos(a) * 0.12, 0.02 + Math.sin(a) * 0.16]; },
        wl: (u) => 0.034 * (1 - Math.pow(u, 1.8)) + 0.001, wr: (u) => 0.05 * (1 - Math.pow(u, 2)) + 0.001,
        th: 0.032, bevel: 0.5,
      };
      F(forged(`glmain${rank}`, main));
      F(forged(`glhook${rank}`, hook));
      // Кромки светятся синим
      E(edgeWire(`glmain${rank}`, main, 'R', 0.006, 0.05), ec, [0, 0, 0], undefined, undefined, 1.2);
      E(edgeWire(`glhook${rank}`, hook, 'R', 0.006, 0.1), ec, [0, 0, 0], undefined, undefined, 1.2);
      D(lathe('glaivebot2', [[0, -0.34], [0.014, -0.29], [0.03, -0.22], [0.026, -0.19], [0.036, -0.14]], 12), [0, 0, 0]);
      // Муфта: накладки и синий камень
      T(lathe('glcollar', [[0.04, 0.1], [0.055, 0.115], [0.055, 0.155], [0.04, 0.17]], 14), [0, 0, 0], undefined, [1.25, 1, 0.9]);
      for (const s of [-1, 1]) T(tube(`glhorn${s}`, [[s * 0.05, 0.13, 0], [s * 0.1, 0.11, 0], [s * 0.125, 0.05, 0]], 0.018, 0.003, 7, 10), [0, 0, 0]);
      for (const z of [-1, 1]) add(gem(rank === 0 ? 0x6a9aff : glowCol, 0.03, [0, 0.135, z * 0.05], out));
      if (rank >= 3) add(halo(glowCol, 0.16, [0.08, 0.5, 0], out, 0.14));
      break;
    }
    case 'daggers': {
      const len = 0.44 + rank * 0.045;
      grip(-0.1, 0.08, 0.032);
      pommel(-0.14, 0.045);
      // Гарда-полумесяц, загнутая к клинку, с шариками
      T(tube('dagguard2', [[-0.12, 0.17, 0], [-0.1, 0.125, 0], [-0.05, 0.1, 0], [0, 0.1, 0], [0.05, 0.1, 0], [0.1, 0.125, 0], [0.12, 0.17, 0]], 0.017, 0.017, 8, 20), [0, 0, 0]);
      for (const s of [-1, 1]) T(G.sphere(0.023, 9, 7), [s * 0.12, 0.175, 0]);
      T(block(0.06, 0.055, 0.056, 0.012), [0, 0.105, 0]);
      // Клинок: у эпических и выше — змеевидный крис
      const o = spec(0.13, len, 0.09, 0.034, { taper: 0.7, tip: 0.34, leaf: 0.12, fuller: rank >= 2 ? undefined : [0.04, 0.55, 0.022], kris: rank >= 2 ? 0.016 : 0 });
      F(forged(`dagger${rank}`, o));
      runes(0.17, 0.13 + len * 0.55, 3, 0.0165, 0.02);
      E(edgeWire(`dagger${rank}`, o, 'LR', 0.0045, 0.06), rank >= 1 ? glowCol : 0x6a9aff, [0, 0, 0], undefined, undefined, 1);
      for (const z of [-1, 1]) if (rank >= 1) add(gem(glowCol, 0.02, [0, 0.105, z * 0.032], out));
      if (rank >= 3) add(halo(glowCol, 0.104, [0, 0.12 + len * 0.6, 0], out, 0.14));
      break;
    }
    case 'warblades': {
      grip(-0.11, 0.1, 0.036);
      pommel(-0.15, 0.05);
      // Гарда с дужкой, закрывающей пальцы
      quillons(0.125, 0.12, 0.03, 0.02, rank >= 2 ? 'claw' : 'ball', 0.066);
      T(tube('wbbow', [[0.1, 0.12, 0], [0.13, 0.03, 0], [0.115, -0.08, 0], [0.05, -0.145, 0], [0.01, -0.15, 0]], 0.013, 0.01, 7, 20, 1.6), [0, 0, 0]);
      // Тесак-сабля: елмань к острию, зазубренный обух
      const len = 0.88 + rank * 0.05;
      const o: BladeSpec = {
        c: (u) => [0.17 * u * u, 0.15 + u * len],
        wl: (u) => 0.05 * (1 - Math.pow(Math.max(0, (u - 0.72) / 0.28), 1.4)) * (1 + 0.12 * u),
        wr: (u) => (0.055 + 0.03 * Math.exp(-(((u - 0.72) / 0.2) ** 2))) * (1 - Math.pow(Math.max(0, (u - 0.72) / 0.28), 2.2)),
        th: 0.042, back: true, bevel: 0.5, fuller: [0.05, 0.68, 0.036],
        tint: rank >= 4 ? [0.3, 0.08, 0.07] : rank === 3 ? [1.05, 0.72, 0.22] : rank === 2 ? [0.32, 0.3, 0.45] : undefined,
      };
      F(forged(`warblade${rank}`, o));
      for (let i = 0; i < 4; i++) {
        const u = 0.24 + i * 0.13;
        const [x, y] = o.c(u);
        S(plate('wbtooth2', [[0.012, -0.03], [-0.045, 0.035], [-0.03, 0.045], [0.012, 0.04]], 0.026, 0.008), [x - o.wl(u) + 0.004, y, 0], [0, 0, -0.34 * u]);
      }
      runes(0.22, 0.15 + len * 0.62, 5, 0.0095, 0.024, (y) => 0.17 * ((y - 0.15) / len) ** 2);
      if (rank >= 2) E(edgeWire(`warblade${rank}`, o, 'R', 0.006), glowCol, [0, 0, 0], undefined, undefined, 1.2);
      if (rank >= 3) add(halo(glowCol, 0.16, [0.08, 0.6, 0], out, 0.14));
      break;
    }
    case 'tome': {
      const cover = [0x2a5a60, 0x2a3f7a, 0x4a2a7a, 0x8a6020, 0x5a0c14][rank];
      const rc = rank === 0 ? 0x7af0ff : glowCol;
      const book = new THREE.Group();
      const bp = (geo: THREE.BufferGeometry, col: number, pos: V3, o: { metal?: number; rough?: number; rot?: V3 } = {}) => book.add(part(geo, col, { pos, rot: o.rot, outline: false, metal: o.metal, rough: o.rough }));
      // Обложки с фаской, корешок с бинтами, блок страниц
      for (const z of [-0.06, 0.06]) bp(block(0.36, 0.46, 0.03, 0.008), cover, [0, 0, z], { rough: 0.7 });
      bp(G.box(0.33, 0.43, 0.09), 0xf0e6cc, [0.012, 0, 0], { rough: 0.9 });
      for (let i = 0; i < 6; i++) bp(G.box(0.004, 0.42, 0.088), 0xd8ccb0, [0.18, 0, 0], { rot: [0, 0, 0] });
      bp(G.cyl(0.065, 0.065, 0.46, 12), cover, [-0.18, 0, 0], { rough: 0.7 });
      for (const y of [-0.15, 0, 0.15]) bp(G.torus(0.066, 0.01, Math.PI * 2, 4, 14), trim, [-0.18, y, 0], { rot: [Math.PI / 2, 0, 0], metal: 0.9 });
      // Уголки, застёжка, тиснёный медальон
      for (const x of [-1, 1]) for (const y of [-1, 1]) bp(plate('tomecorner', [[0, 0], [0.07, 0], [0, 0.07]], 0.012, 0.003), trim, [x * 0.17 - (x > 0 ? 0 : 0), y * 0.22, 0.078], { rot: [0, 0, x > 0 ? (y > 0 ? Math.PI : Math.PI / 2) : y > 0 ? -Math.PI / 2 : 0], metal: 0.9, rough: 0.3 });
      bp(G.box(0.1, 0.06, 0.15), 0x3a2414, [0.17, 0, 0], { rough: 0.8 });
      bp(G.box(0.03, 0.07, 0.16), trim, [0.2, 0, 0], { metal: 0.9 });
      bp(G.torus(0.09, 0.012, Math.PI * 2, 6, 20), trim, [0, 0, 0.08], { metal: 0.9 });
      const rune = new THREE.Mesh(G.torus(0.06, 0.01, Math.PI * 2, 4, 16), toon(rc, { emissive: rc, emissiveIntensity: 1 }));
      rune.position.z = 0.082;
      book.add(rune);
      const eye = new THREE.Mesh(G.ico(0.035, 1), toon(rc, { emissive: rc, emissiveIntensity: 1.2 }));
      eye.position.z = 0.085;
      book.add(eye);
      out.glow.push(eye);
      book.add(halo(rc, 0.22, [0, 0, 0.1], out, rank >= 2 ? 0.3 : 0.18));
      book.position.set(0, 0.12, 0.08);
      book.rotation.set(-0.3, 0.3, 0);
      add(book);
      if (rank >= 1) {
        const orbit = new THREE.Group();
        orbit.userData.anim = true;
        for (let i = 0; i < 1 + rank; i++) {
          const a = (i / (1 + rank)) * Math.PI * 2;
          const pg = new THREE.Mesh(G.box(0.08, 0.1, 0.004), glow(rc, 0.7, false));
          pg.position.set(Math.cos(a) * 0.32, Math.sin(a * 2) * 0.05, Math.sin(a) * 0.32);
          pg.rotation.y = -a;
          orbit.add(pg);
        }
        orbit.position.set(0, 0.12, 0.08);
        out.spin.push(orbit);
        add(orbit);
      }
      break;
    }
    case 'totemstaff': {
      Wd(tube('totshaft', [[0, -0.25, 0], [0.012, 0.3, 0], [-0.01, 0.75, 0.006], [0, 1.05, 0]], 0.048, 0.04, 8, 20), [0, 0, 0]);
      grip(-0.05, 0.15, 0.05);
      // Резные лики тотема: сова снизу, медведь сверху; между ними — кольца с бусинами
      for (let i = 0; i < 2; i++) {
        const y = 1.12 + i * 0.225;
        add(part(totemFace(i), 0xffffff, { pos: [0, y, 0], outline: false, map: woodTex(), rough: 0.78 }));
        Wd(lathe('totring', [[0.06, -0.018], [0.092, -0.014], [0.096, 0], [0.092, 0.014], [0.06, 0.018]], 16), [0, y - 0.122, 0], undefined, undefined, 0x3a2416);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          C(G.sphere(0.0115, 7, 5), [0xe8dcc0, 0xc9343a, 0x2ab8c8][k % 3], [Math.sin(a) * 0.097, y - 0.122, Math.cos(a) * 0.097]);
        }
      }
      // Рогатый череп на вершине
      const sk = skull();
      sk.jaw.rotation.x = 0.12;
      const top = new THREE.Group();
      top.add(sk.head);
      sk.head.add(sk.jaw);
      top.position.set(0, 1.62, 0.02);
      top.scale.setScalar(0.62);
      add(top);
      const ec = rank === 0 ? 0x7af0ff : glowCol;
      for (const x of [-0.05, 0.05]) {
        const e = E(G.sphere(0.017, 8, 6), ec, [x, 1.614, 0.108], undefined, undefined, 1.3);
        out.glow.push(e);
      }
      for (const s of [-1, 1]) add(part(horn(`tothorn${s}`, [[s * 0.085, 1.69, 0], [s * 0.19, 1.73, -0.02], [s * 0.25, 1.84, -0.05], [s * 0.21, 1.96, -0.04]], 0.034, 0.005, { base: 0x6a5038, tip: 0xefe4cc, rings: 7 }), 0xffffff, { outline: false, rough: 0.5 }));
      // Перья с очином и опахалом на шнурках
      const fc = [0xe94b3c, 0xf4f0e8, 0x2ab8c8];
      for (let i = 0; i < 2 + rank; i++) {
        const a = (i / (2 + rank)) * Math.PI * 2;
        const x = Math.cos(a) * 0.13;
        const z = Math.sin(a) * 0.13;
        C(G.cyl(0.004, 0.004, 0.1, 4), 0x3a2414, [x, 0.95, z]);
        C(G.sphere(0.014, 8, 6), [0x2ab8c8, 0xc9343a, 0xe8dcc0][i % 3], [x, 0.9, z]);
        add(part(featherGeo(0.2, 0.03, 0.1, 5), fc[i % 3], { pos: [x, 0.895, z], rot: [Math.PI, -a + Math.PI / 2, 0.08], outline: false, side: THREE.DoubleSide, map: plumeTex(), rough: 0.7 }));
      }
      add(halo(ec, 0.192, [0, 1.62, 0], out, 0.14));
      if (rank >= 2) add(gem(glowCol, 0.045, [0, 1.12, 0.13], out));
      break;
    }
    case 'bell': {
      grip(-0.12, 0.2, 0.036);
      T(lathe('bellknob', [[0, -0.2], [0.04, -0.18], [0.05, -0.14], [0.038, -0.12]], 10), [0, 0, 0]);
      T(lathe('bellneck', [[0.036, 0.2], [0.05, 0.26], [0.03, 0.33], [0.05, 0.36]], 10), [0, 0, 0]);
      // Колокол настоящей формы: плечо, юбка, раструб с губой
      const bc = rank === 0 ? 0xc9a24a : rank >= 4 ? 0x8a2a1a : METAL[r];
      const bell = part(lathe('bellbody', [[0.0, 0.0], [0.07, 0.0], [0.09, -0.04], [0.1, -0.12], [0.13, -0.2], [0.2, -0.26], [0.21, -0.28], [0.19, -0.285], [0.17, -0.25]], 24), bc, { pos: [0, 0.66, 0], outline: false, metal: 0.9, rough: 0.3, side: THREE.DoubleSide });
      add(bell);
      for (const y of [0.56, 0.47]) T(G.torus(y > 0.5 ? 0.105 : 0.15, 0.008, Math.PI * 2, 4, 20), [0, y, 0], [Math.PI / 2, 0, 0]);
      const tc = rank === 0 ? 0x7af0ff : glowCol;
      const tongue = E(G.sphere(0.045, 10, 8), tc, [0, 0.42, 0], undefined, undefined, 1.2);
      out.glow.push(tongue);
      C(G.cyl(0.006, 0.006, 0.2, 3), 0x3a2a1a, [0, 0.53, 0]);
      for (const s of [-1, 1]) C(plate('ribbon', [[0, 0], [0.035, 0], [0.04, -0.3], [0.02, -0.26], [0, -0.32]], 0.004, 0.001), s < 0 ? 0xe94b3c : 0x2ab8c8, [s * 0.05, 0.36, 0.04], [0, 0, s * 0.2]);
      add(halo(tc, 0.192, [0, 0.5, 0], out, 0.14));
      if (rank >= 2) add(gem(glowCol, 0.035, [0, 0.58, 0.11], out));
      break;
    }
    case 'claws': {
      // Кожаный наруч со стёганым краем, ремнями на пряжках и заклёпками; выгнутый щиток на тыльной стороне
      // кисти, из него в стальных гнёздах растут три изогнутых когтя вдоль пальцев
      L(lathe('clawbrace3', [[0.079, -0.18], [0.085, -0.165], [0.083, -0.12], [0.074, -0.03], [0.07, 0.0], [0.064, 0.02]], 16), [0, 0, 0]);
      C(G.sphere(0.074, 14, 10), 0x4a4e54, [0, -0.15, 0], undefined, [1, 0.4, 1], { rough: 0.95 });
      add(part(furRing('clawfur', 0.062, 11, 0.075, 0.042, { flare: 0.42, seed: 21 }), 0x8a8e94, { pos: [0, -0.15, 0], outline: false, map: furTex(), side: THREE.DoubleSide }));
      L(G.torus(0.083, 0.01, Math.PI * 2, 5, 18), [0, -0.172, 0], [Math.PI / 2, 0, 0], undefined, 0x2a1a10);
      for (const y of [-0.125, -0.06]) {
        const br = 0.077 - (y + 0.06) * 0.1;
        L(G.torus(br + 0.004, 0.009, Math.PI * 2, 5, 20), [0, y, 0], [Math.PI / 2, 0, 0], [1, 1, 0.8], 0x2a1a10);
        T(G.box(0.03, 0.03, 0.01), [Math.sin(1.25) * (br + 0.012), y, Math.cos(1.25) * (br + 0.012)], [0, 1.25, 0]);
        T(G.box(0.006, 0.026, 0.014), [Math.sin(1.25) * (br + 0.017), y, Math.cos(1.25) * (br + 0.017)], [0, 1.25, 0]);
      }
      for (let i = 0; i < 6; i++) {
        const a = -1.1 + i * 0.44;
        T(G.sphere(0.008, 5, 4), [Math.sin(a) * 0.081, -0.092, Math.cos(a) * 0.081]);
      }
      // Щиток: выгнутая пластина по тыльной стороне кисти с толщиной и гребнем посередине
      add(part(lathe('clawguard2', [[0.064, -0.01], [0.077, -0.008], [0.084, 0.04], [0.08, 0.095], [0.066, 0.098], [0.071, 0.04]], 14, -1.05, 2.1), darkSteel, { outline: 0.006, metal: 0.85, rough: 0.35, map: metalTex() }));
      T(G.torus(0.079, 0.007, 2.1, 4, 14), [0, 0.0, 0], [Math.PI / 2, 0, Math.PI / 2 - 1.05], undefined);
      T(G.box(0.01, 0.1, 0.01), [0, 0.045, 0.084]);
      for (let i = -1; i <= 1; i++) {
        const len = 0.34 + rank * 0.04 - Math.abs(i) * 0.05;
        const cc = rank >= 2 ? steelCol : 0xe8e0d0;
        const x = i * 0.05;
        // Гнездо когтя: стальная муфта с ободком
        D(G.cyl(0.026, 0.031, 0.05, 8), [x, 0.085, 0.062 - Math.abs(i) * 0.008], [0.1, 0, -i * 0.15]);
        T(G.torus(0.027, 0.006, Math.PI * 2, 4, 10), [x, 0.11, 0.064 - Math.abs(i) * 0.008], [Math.PI / 2 + 0.1, 0, -i * 0.15]);
        add(part(tube(`claw2|${len}`, [[0, 0, 0], [0, len * 0.45, len * 0.05], [0, len * 0.8, -len * 0.08], [0, len, -len * 0.32]], 0.027, 0.004, 6, 16, 0.55), cc, { pos: [x, 0.09, 0.062 - Math.abs(i) * 0.008], rot: [0.1, 0, -i * 0.15], outline: false, metal: rank >= 2 ? 0.9 : 0, rough: rank >= 2 ? 0.25 : 0.45 }));
      }
      if (rank >= 2) add(gem(glowCol, 0.03, [0, 0.03, 0.088], out));
      if (rank >= 3) add(halo(glowCol, 0.144, [0, 0.25, 0.08], out, 0.14));
      break;
    }
    case 'knuckles': {
      // Кастет с отверстиями под пальцы и вбитыми клыками
      const holes: Pt[][] = [];
      for (let i = 0; i < 4; i++) {
        const cx = (i - 1.5) * 0.052;
        const h: Pt[] = [];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          h.push([cx + Math.cos(a) * 0.019, 0.035 + Math.sin(a) * 0.019]);
        }
        holes.push(h);
      }
      T(plate('knuck', [[-0.1, 0.0], [0.1, 0.0], [0.112, 0.045], [0.105, 0.07], [0.078, 0.06], [0.052, 0.078], [0.026, 0.062], [0, 0.08], [-0.026, 0.062], [-0.052, 0.078], [-0.078, 0.06], [-0.105, 0.07], [-0.112, 0.045]], 0.05, 0.01, holes), [0, 0, 0.03]);
      T(plate('knuckgrip', [[-0.05, -0.06], [0.05, -0.06], [0.09, 0], [-0.09, 0]], 0.04, 0.01), [0, 0, 0.0]);
      for (let i = 0; i < 4; i++) C(tube(`fang2${i % 2}`, [[0, 0, 0], [0, 0.07 + (i % 2) * 0.03, 0.004], [0, 0.13 + (i % 2) * 0.04, -0.035]], 0.022, 0.003, 6, 10), 0xf4ecd8, [(i - 1.5) * 0.052, 0.08, 0.04], undefined, undefined, { rough: 0.4 });
      // Боевая перчатка: кожаный раструб с отворотом, обмотка запястья, стальные пластинки
      L(lathe('knuckcuff', [[0.066, -0.19], [0.082, -0.19], [0.083, -0.17], [0.074, -0.1], [0.068, -0.05], [0.066, -0.01], [0.058, 0.01]], 18), [0, 0, 0]);
      C(G.sphere(0.076, 14, 10), 0x7a7e84, [0, -0.18, 0], undefined, [1, 0.5, 1], { rough: 0.95 });
      L(wrap(0.072, -0.11, -0.03, 4, 0.009), [0, 0, 0], undefined, undefined, 0x2a1a10);
      T(G.torus(0.081, 0.008, Math.PI * 2, 5, 22), [0, -0.182, 0], [Math.PI / 2, 0, 0]);
      for (let i = -1; i <= 1; i++) S(plate('knucklame', [[-0.016, -0.045], [0.016, -0.045], [0.02, 0.03], [0, 0.045], [-0.02, 0.03]], 0.01, 0.003), [Math.sin(i * 0.62) * 0.079, -0.125, Math.cos(i * 0.62) * 0.079], [0, i * 0.62, 0]);
      if (rank >= 2) add(gem(glowCol, 0.024, [0, 0.03, 0.062], out));
      if (rank >= 3) add(halo(glowCol, 0.128, [0, 0.16, 0.04], out, 0.14));
      break;
    }
    case 'sickles': {
      grip(-0.11, 0.1, 0.03);
      D(lathe('sickfer', [[0.032, 0.1], [0.04, 0.13], [0.034, 0.17]], 10), [0, 0, 0]);
      // Серп-полумесяц: от втулки дугой вверх и вниз, заточен изнутри, снаружи толстый обух с зубцами
      const sk: BladeSpec = {
        c: (u) => { const a = 3.36 - u * 3.84; return [0.175 + Math.cos(a) * 0.185, 0.2 + Math.sin(a) * 0.235]; },
        wl: (u) => 0.03 * (1 - Math.pow(u, 2.6)) + 0.001,
        wr: (u) => (0.03 + 0.032 * Math.sin(Math.min(1, u * 1.15) * Math.PI)) * (1 - Math.pow(u, 3)) + 0.001,
        th: 0.036, back: true, bevel: 0.35, fuller: rank >= 1 ? [0.06, 0.74, 0.022] : undefined,
        tint: rank >= 4 ? [0.3, 0.08, 0.07] : rank === 3 ? [1.05, 0.72, 0.22] : rank === 2 ? [0.32, 0.3, 0.45] : undefined,
      };
      F(forged(`sickle${rank}`, sk));
      if (rank >= 1) for (let i = 0; i < 3; i++) {
        const a = 2.4 - i * 0.55;
        C(tube('sicktooth', [[0, 0, 0], [0.004, 0.035, 0], [0.024, 0.07, 0]], 0.017, 0.002, 6, 8, 0.7), 0xf0e6cc, [0.175 + Math.cos(a) * 0.21, 0.2 + Math.sin(a) * 0.262, 0], [0, 0, a - Math.PI / 2], undefined, { rough: 0.5 });
      }
      if (rank >= 2) E(edgeWire(`sickle${rank}`, sk, 'R', 0.006, 0.06), glowCol, [0, 0, 0], undefined, undefined, 1.15);
      // Перья и клык на шнуре у втулки
      for (const s0 of [-1, 1]) L(plate('sickfeather', [[0, 0], [0.018, -0.03], [0.022, -0.09], [0.006, -0.15], [-0.014, -0.09], [-0.014, -0.03]], 0.005, 0.0015), [-0.03, 0.13, s0 * 0.03], [s0 * 0.25, 0, -0.35], undefined, s0 < 0 ? 0x8a3a2a : 0x3a3e46);
      if (rank >= 3) add(halo(glowCol, 0.16, [0.12, 0.32, 0], out, 0.14));
      break;
    }
    case 'blunderbuss':
    case 'handcannon':
    case 'runerifle': {
      // Огнестрел гнома: приклад назад (−y), ствол вперёд (+y), верх — +z
      const cannon = tpl === 'handcannon';
      const rifle = tpl === 'runerifle';
      const len = rifle ? 0.95 : cannon ? 0.55 : 0.75;
      const brass = rank >= 4 ? 0xc05a2c : rank >= 2 ? GOLD : 0xc8a24a;
      const B = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => C(geo, brass, pos, rot, scale, { metal: 0.92, rough: 0.28 });
      const wood = [0x84552f, 0x633a22, 0x46302e, 0x74301e, 0x2a1618][rank];
      // Точёное ложе: щека приклада, тонкая шейка под кулак, цевьё под ствол
      const fe = len * 0.7;
      const k = cannon ? 1.18 : 1;
      Wd(loft(`gunstock|${tpl}`, [[-0.43, -0.075, 0.07, 0.16], [-0.41, -0.072, 0.086 * k, 0.176], [-0.33, -0.062, 0.088 * k, 0.15], [-0.22, -0.042, 0.074, 0.105], [-0.11, -0.03, 0.062, 0.076], [0.0, -0.012, 0.08 * k, 0.092], [0.12, -0.008, 0.088 * k, 0.09], [fe * 0.7, -0.006, 0.078 * k, 0.074], [fe - 0.03, -0.004, 0.066 * k, 0.058], [fe, 0.0, 0.03, 0.025]], 16), [0, 0, 0], undefined, undefined, wood);
      // Затыльник, накладки на цевьё и прикладе
      B(loft(`gunbutt|${k}`, [[-0.012, 0, 0.066 * k, 0.16], [0, 0, 0.092 * k, 0.186], [0.018, 0.002, 0.092 * k, 0.182], [0.026, 0.002, 0.08 * k, 0.17]], 16), [0, -0.432, -0.075]);
      B(loft(`gunnose|${k}`, [[-0.03, 0, 0.073 * k, 0.066], [0, 0, 0.075 * k, 0.064], [0.028, 0.002, 0.06 * k, 0.05], [0.036, 0.004, 0.02, 0.02]], 14), [0, fe - 0.02, -0.004]);
      // Ствол: токарный профиль с поясками и дулом
      const br = cannon ? 0.085 : 0.048;
      const prof: Pt[] = rifle
        ? [[0, -0.012], [br * 1.1, -0.01], [br * 1.3, 0.0], [br * 1.25, 0.05], [br * 1.08, 0.07], [br, len * 0.5], [br * 0.95, len - 0.06], [br * 1.2, len - 0.045], [br * 1.24, len - 0.01], [br * 1.1, len], [br * 0.55, len], [br * 0.5, len - 0.08]]
        : cannon
          ? [[0, -0.03], [br * 0.9, -0.022], [br * 1.3, 0], [br * 1.35, 0.05], [br * 1.18, 0.07], [br * 1.12, 0.12], [br, len * 0.6], [br * 1.05, len - 0.1], [br * 1.36, len - 0.06], [br * 1.42, len - 0.03], [br * 1.3, len], [br * 0.8, len], [br * 0.72, len - 0.12]]
          : [[0, -0.012], [br * 1.1, -0.01], [br * 1.28, 0], [br * 1.2, 0.05], [br * 1.02, 0.07], [br * 0.92, len * 0.6], [br * 1.1, len * 0.78], [br * 1.55, len * 0.91], [br * 2.25, len - 0.012], [br * 2.3, len], [br * 2.05, len + 0.004], [br * 1.35, len * 0.9], [br * 0.8, len * 0.76]];
      S(lathe(`barrel2|${tpl}`, prof, rifle ? 8 : 20), [0, 0.02, 0.05], [0, rifle ? Math.PI / 8 : 0, 0]);
      C(G.cyl(br * (rifle ? 0.52 : cannon ? 0.76 : 0.9), br * 0.5, 0.01, 14), 0x08080a, [0, 0.02 + len * (rifle ? 0.93 : cannon ? 0.8 : 0.79), 0.05]);
      if (!rifle && !cannon) B(G.torus(br * 2.24, 0.011, Math.PI * 2, 6, 28), [0, 0.02 + len, 0.05], [Math.PI / 2, 0, 0]);
      // Ложевые кольца с винтом, шомпол в скобах, мушка и целик
      for (const f of rifle ? [0.26, 0.5, 0.68] : cannon ? [0.3, 0.58] : [0.28, 0.6]) {
        const y = 0.02 + len * f;
        B(lathe(`gunband|${br}`, [[br * 1.03, -0.018], [br * 1.13, -0.015], [br * 1.16, 0], [br * 1.13, 0.015], [br * 1.03, 0.018]], 18), [0, y, 0.05]);
        for (const s of [-1, 1]) if (f * len < fe) B(G.box(0.008, 0.026, 0.055), [s * 0.043 * k, y, 0.012]);
      }
      C(G.cyl(0.0085, 0.0085, len * 0.72, 6), 0xa0764a, [0, 0.06 + len * 0.36, -0.052]);
      B(G.sphere(0.013, 8, 6), [0, 0.06 + len * 0.72, -0.052]);
      for (const f of [0.22, 0.5]) B(G.torus(0.013, 0.005, Math.PI * 2, 5, 10), [0, 0.06 + len * f, -0.052], [Math.PI / 2, 0, 0]);
      if (!cannon && !rifle) B(G.sphere(0.012, 8, 6), [0, len * 0.76, 0.05 + br * 1.1]);
      // Ударный замок справа: доска, курок с кремнём, огниво, полка; слева — резная накладка
      D(plate('gunlock', [[-0.028, -0.07], [0.02, -0.075], [0.03, 0], [0.024, 0.07], [0, 0.1], [-0.022, 0.06]], 0.012, 0.004), [0.043 * k, 0.03, 0.012], [0, Math.PI / 2, 0]);
      D(tube('guncock', [[0, 0, 0], [0, -0.025, 0.035], [0, -0.01, 0.07], [0, 0.022, 0.08]], 0.012, 0.008, 7, 12), [0.056 * k, 0.0, 0.01]);
      C(G.box(0.014, 0.022, 0.016), 0x5a5a62, [0.056 * k, 0.03, 0.09]);
      S(tube('gunfrizzen', [[0, 0, 0], [0, 0.012, 0.03], [0, 0.0, 0.055]], 0.011, 0.008, 6, 8), [0.056 * k, 0.062, 0.03]);
      B(G.sphere(0.014, 8, 6), [0.056 * k, 0.05, 0.026], undefined, [1, 1.4, 0.7]);
      for (const y of [-0.02, 0.09]) B(G.sphere(0.009, 7, 5), [0.051 * k, y, 0.012]);
      B(plate('gunside', [[-0.018, -0.08], [0.004, -0.06], [0.016, 0], [0.004, 0.05], [0.018, 0.095], [-0.012, 0.075], [-0.02, 0.01]], 0.01, 0.003), [-0.043 * k, 0.03, 0.01], [0, Math.PI / 2, 0]);
      // Спусковая скоба с завитком, спуск
      B(tube('gunguard', [[0, 0.02, -0.045], [0, 0.005, -0.082], [0, -0.04, -0.098], [0, -0.085, -0.088], [0, -0.1, -0.066], [0, -0.13, -0.066]], 0.0085, 0.006, 6, 24, 1.8), [0, 0, 0]);
      D(tube('guntrig', [[0, -0.03, -0.045], [0, -0.038, -0.068], [0, -0.028, -0.084]], 0.007, 0.005, 6, 8), [0, 0, 0]);
      // Инкрустация приклада: звезда и лоза (с редкостью — богаче)
      const star: Pt[] = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; const r0 = i % 4 === 0 ? 0.036 : i % 2 ? 0.011 : 0.022; return [Math.sin(a) * r0, Math.cos(a) * r0] as Pt; });
      for (const s of [-1, 1]) {
        B(plate('gunstar', star, 0.008, 0.002), [s * 0.0445 * k, -0.335, -0.06], [0, Math.PI / 2, 0]);
        if (rank >= 1) B(tube('gunvine', [[0, -0.28, -0.04], [0, -0.25, -0.066], [0, -0.215, -0.03], [0, -0.18, -0.052], [0, -0.155, -0.028]], 0.0045, 0.002, 5, 24), [s * 0.0405 * k, 0, 0], [0, 0, s * -0.05]);
        if (rank >= 2) add(gem(glowCol, 0.02, [s * 0.05 * k, -0.335, -0.06], out));
      }
      // Гравированная лоза по верху ствола
      if (rank >= 1 && !rifle) {
        const vine: V3[] = Array.from({ length: 13 }, (_, i) => { const u = i / 12; const a = Math.sin(u * Math.PI * 5) * 0.42; const r0 = br * (cannon ? 1.07 : 0.99); return [Math.sin(a) * r0, 0.02 + len * (0.12 + u * 0.42), 0.05 + Math.cos(a) * r0]; });
        (rank >= 2 ? E(tube(`barrelvine${tpl}`, vine, 0.006, 0.004, 5, 48), glowCol, [0, 0, 0], undefined, undefined, 1.1) : B(tube(`barrelvine${tpl}`, vine, 0.006, 0.004, 5, 48), [0, 0, 0]));
      }
      if (rifle) {
        // Руны вдоль ствола и оптика на кольцах
        const rc = rank === 0 ? 0x7ae0ff : glowCol;
        const rl = E(runeLine(`rifle${rank}`, 5, len * 0.42, len * 0.9, 0.026, 0.0005), rc, [0, 0, 0.05 + br * 0.985], undefined, undefined, 1.2);
        out.glow.push(rl);
        rl.userData.still = true;
        D(lathe('riflescope', [[0.02, 0], [0.03, 0.01], [0.03, 0.04], [0.019, 0.055], [0.019, 0.17], [0.034, 0.2], [0.034, 0.235], [0.026, 0.235], [0.024, 0.21]], 16), [0, 0.1, 0.05 + br + 0.042]);
        C(G.sphere(0.024, 10, 8), 0x6ac8f0, [0, 0.33, 0.05 + br + 0.042], undefined, [1, 0.3, 1], { metal: 0.4, rough: 0.08 });
        for (const y of [0.17, 0.25]) B(G.torus(0.024, 0.007, Math.PI * 2, 5, 14), [0, y, 0.05 + br + 0.042], [Math.PI / 2, 0, 0]);
        for (const y of [0.17, 0.25]) B(G.box(0.012, 0.014, 0.03), [0, y, 0.05 + br + 0.012]);
      }
      if (cannon) {
        // Винград и цапфы, у легендарной — драконья пасть у дула
        B(lathe('cancasc', [[0, -0.115], [0.022, -0.105], [0.03, -0.085], [0.018, -0.062], [0.03, -0.045], [0.06, -0.03]], 14), [0, 0.02, 0.05]);
        for (const s of [-1, 1]) B(G.cyl(0.024, 0.024, 0.04, 12), [s * 0.1, 0.2, 0.05], [0, 0, Math.PI / 2]);
      }
      if (rank >= 3) {
        // Клыки-накладки вокруг дула
        const R = cannon ? 0.118 : rifle ? 0.056 : 0.1;
        for (const s of [-1, 1]) B(tube(`gunfang${tpl}${s}`, [[s * (R - 0.012) * (cannon || rifle ? 1 : 0.62), len - 0.12, 0.05], [s * (R + 0.02) * (cannon || rifle ? 1 : 0.95), len - 0.03, 0.055], [s * (R + 0.026), len + 0.06, 0.065], [s * (R - 0.012), len + 0.14, 0.075]], rifle ? 0.016 : 0.024, 0.003, 7, 14), [0, 0, 0]);
        add(halo(glowCol, 0.16, [0, len * 0.9, 0.05], out, 0.14));
      }
      break;
    }
    case 'spear': {
      // Копьё: ясеневое древко с подтоком, кожаная обмотка у хвата, перо с ребром жёсткости и крыльями
      Wd(lathe('spshaft', [[0.026, -0.78], [0.032, -0.6], [0.036, 0.0], [0.034, 0.6], [0.028, 0.98]], 10), [0, 0, 0], undefined, undefined, rank >= 4 ? 0x3a1618 : rank >= 3 ? 0x6a2a1c : WOOD);
      grip(-0.16, 0.16, 0.041);
      D(lathe('spbutt', [[0, -0.95], [0.018, -0.88], [0.034, -0.78], [0.032, -0.7]], 10), [0, 0, 0]);
      const hl = 0.34 + rank * 0.04;
      if (rank === 0) {
        // Обожжённый кол с кремнёвым наконечником на жилах
        C(plate('spflint', [[0, 0.3], [0.05, 0.17], [0.06, 0.06], [0.03, 0], [-0.035, 0.0], [-0.055, 0.08], [-0.045, 0.19]], 0.04, 0.014), 0x6a6c74, [0, 0.96, 0], undefined, undefined, { rough: 0.4 });
        L(wrap(0.036, 0.88, 1.0, 5, 0.011), [0, 0, 0], undefined, undefined, 0xb89a68);
      } else {
        D(lathe('spsock', [[0.03, 0.84], [0.042, 0.9], [0.038, 1.0], [0.046, 1.04], [0.03, 1.08]], 12), [0, 0, 0]);
        const o = spec(1.05, hl, 0.13 + rank * 0.012, 0.05, { taper: 0.5, leaf: 0.75, tip: 0.3, bevel: 0.7 });
        F(forged(`spear${rank}`, o));
        if (rank >= 4) E(edgeWire('spear4', o, 'LR', 0.007), 0xff6a2a, [0, 0, 0], undefined, undefined, 1.3);
        T(tube(`spridge${rank}`, [[0, 1.02, 0], [0, 1.04 + hl * 0.8, 0]], 0.02, 0.006, 6, 4), [0, 0, 0]);
        // Крылья-упоры
        for (const s of [-1, 1]) T(plate(`spwing${rank >= 3}`, rank >= 3 ? [[0, 0], [0.09, 0.03], [0.17, 0.16], [0.1, 0.1], [0.05, 0.11], [0, 0.07]] : [[0, 0], [0.09, 0.015], [0.11, 0.05], [0.05, 0.05], [0, 0.07]], 0.024, 0.008), [s * 0.02, 0.94, 0], [0, s < 0 ? Math.PI : 0, 0]);
        // Цветной хвост под пером
        const tc = rank === 1 ? 0x2f5c9a : rank === 2 ? 0x5a2f94 : rank === 3 ? 0xf4ecd8 : 0xc02a1a;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; C(plate('sptassel', [[-0.02, 0], [0.02, 0], [0.026, -0.12], [0, -0.22], [-0.024, -0.12]], 0.008, 0.002), tc, [Math.cos(a) * 0.036, 0.9, Math.sin(a) * 0.036], [Math.sin(a) * 0.25, -a, -Math.cos(a) * 0.25], undefined, { rough: 0.85 }); }
        
        if (rank >= 1) add(gem(glowCol, 0.026, [0, 0.96, 0.046], out));
        if (rank >= 3) for (const y of [0.34, 0.62]) T(G.torus(0.04, 0.012, Math.PI * 2, 5, 14), [0, y, 0], [Math.PI / 2, 0, 0]);
      }
      break;
    }
    case 'flail': {
      // Кистень: рукоять, цепь и шипастый шар. Цепь с шаром — маятник (userData.swing, качает heroes.ts)
      Wd(lathe('flhaft', [[0.034, -0.2], [0.042, -0.1], [0.04, 0.3], [0.036, 0.52]], 10), [0, 0, 0], undefined, undefined, rank >= 4 ? 0x3a1618 : WOOD);
      grip(-0.14, 0.14, 0.044);
      T(lathe('flcap', [[0, -0.27], [0.036, -0.26], [0.052, -0.22], [0.044, -0.18]], 10), [0, 0, 0]);
      D(lathe('fltop', [[0.04, 0.44], [0.05, 0.48], [0.05, 0.56], [0.03, 0.6], [0, 0.61]], 10), [0, 0, 0]);
      T(G.torus(0.028, 0.01, Math.PI * 2, 5, 12), [0, 0.625, 0]);
      const sw = new THREE.Group();
      sw.userData.anim = true;
      sw.position.set(0, 0.64, 0);
      const cl = rank === 0 ? 3 : 5;
      for (let i = 0; i < cl; i++) sw.add(part(G.torus(0.024, 0.0085, Math.PI * 2, 5, 10), darkSteel, { pos: [0, -0.02 - i * 0.044, 0], rot: [0, i % 2 ? Math.PI / 2 : 0, 0], scale: [0.8, 1.25, 1], outline: false, metal: 0.85, rough: 0.35 }));
      const by = -0.03 - cl * 0.044;
      if (rank === 0) {
        // Било цепа: окованный деревянный брусок
        sw.add(part(lathe('flbar', [[0, -0.36], [0.04, -0.35], [0.052, -0.2], [0.045, 0], [0, 0.01]], 10), 0x7a5230, { pos: [0, by, 0], outline: false, map: woodTex() }));
        for (const y of [-0.06, -0.3]) sw.add(part(G.torus(0.05, 0.012, Math.PI * 2, 5, 14), darkSteel, { pos: [0, by + y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.8, rough: 0.4 }));
      } else {
        const R = 0.105 + rank * 0.008;
        const cy = by - R;
        sw.add(part(G.sphere(R, 16, 12), rank >= 4 ? 0x3a1414 : steelCol, { pos: [0, cy, 0], outline: false, metal: 0.75, rough: 0.35, map: metalTex() }));
        for (const ax of [0, Math.PI / 2]) sw.add(part(G.torus(R * 1.01, 0.013, Math.PI * 2, 5, 22), trim, { pos: [0, cy, 0], rot: [0, ax, 0], outline: false, metal: 0.85, rough: 0.3 }));
        // Шипы по вершинам икосаэдра
        const ph = (1 + Math.sqrt(5)) / 2;
        for (const [x, y, z] of [[0, 1, ph], [0, 1, -ph], [0, -1, ph], [0, -1, -ph], [1, ph, 0], [1, -ph, 0], [-1, ph, 0], [-1, -ph, 0], [ph, 0, 1], [ph, 0, -1], [-ph, 0, 1], [-ph, 0, -1]] as V3[]) {
          const n = new THREE.Vector3(x, y, z).normalize();
          const L0 = 0.07 + rank * 0.012;
          const m = part(G.cone(0.026, L0, 6), rank >= 4 ? 0xff7a3a : rank >= 3 ? trim : edgeCol, { outline: false, metal: 0.6, rough: 0.25 });
          m.position.copy(n).multiplyScalar(R + L0 * 0.42).add(new THREE.Vector3(0, cy, 0));
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
          sw.add(m);
        }
        if (rank >= 2) { const c = new THREE.Mesh(G.torus(R * 1.02, 0.007, Math.PI * 2, 4, 22), toon(glowCol, { emissive: glowCol, emissiveIntensity: 1.1 })); c.position.y = cy; c.rotation.x = Math.PI / 2; sw.add(c); }
      }
      add(sw);
      w.userData.swing = sw;
      w.userData.swingLen = 0.34;
      break;
    }
    case 'spellblade': {
      // Клинок чародея: витая гарда-полумесяц, у редких и выше клинок — парящие осколки кристалла
      grip(-0.13, 0.11, 0.032);
      pommel(-0.17, 0.048);
      T(tube('sbguard', [[-0.17, 0.26, 0], [-0.19, 0.17, 0], [-0.12, 0.11, 0], [0, 0.1, 0], [0.12, 0.11, 0], [0.19, 0.17, 0], [0.17, 0.26, 0]], 0.02, 0.008, 7, 30), [0, 0, 0]);
      T(block(0.07, 0.07, 0.06, 0.012), [0, 0.13, 0]);
      const cc = [0x8fc8ff, 0x2a9ae8, 0x7a3ae0, 0xf0a81c, 0xe0341c][rank];
      if (rank === 0) {
        // Узкий клинок-рапира: руны в доле ещё спят
        F(forged('spellblade0', spec(0.16, 0.74, 0.085, 0.034, { taper: 0.72, tip: 0.26, fuller: [0.04, 0.8, 0.042] })), undefined, undefined, undefined, 0xb4c8dc);
        C(runeLine('sb0', 5, 0.22, 0.64, 0.024, 0.0085), 0x4a9ae0, [0, 0, 0], undefined, undefined, { rough: 0.3 });
      } else {
        // Гранёные осколки, нанизанные на луч света: вместе — один меш
        const n = 4 + Math.min(2, rank - 1);
        let y = 0.18;
        const shards: THREE.BufferGeometry[] = [];
        for (let i = 0; i < n; i++) {
          const last = i === n - 1;
          const h = last ? 0.34 : 0.16 + (i % 2) * 0.03;
          const hw = 0.064 * (1 - i / (n * 1.9)) + 0.005 * rank;
          const y0 = y;
          const sk = (i % 2 ? 1 : -1) * 0.008;
          const w0 = (u: number) => hw * (u < 0.3 ? 0.35 + 2.17 * u : last ? 1 - Math.pow((u - 0.3) / 0.7, 1.25) * 0.98 : u < 0.78 ? 1 : 1 - ((u - 0.78) / 0.22) * 0.72);
          shards.push(forged(`sbshard${i}|${n}|${rank}`, { c: (u) => [sk * Math.sin(u * 3), y0 + u * h], wl: w0, wr: (u) => w0(Math.min(1, u * 1.04)), th: 0.062, bevel: 0.42, segs: 12 }));
          y += h + 0.018;
        }
        const crystal = new THREE.Mesh(mergeG(`sb|${n}|${rank}`, shards), toon(cc, { emissive: cc, emissiveIntensity: 0.3, rough: 0.12, metal: 0.25, vertexColors: true }));
        add(crystal);
        E(G.cyl(0.0075, 0.005, y - 0.3, 6), 0xffffff, [0, 0.16 + (y - 0.3) / 2, 0], undefined, undefined, 0.9);
        if (rank >= 2) {
          const ob = new THREE.Group();
          ob.userData.anim = true;
          for (let i = 0; i < rank; i++) { const a = (i / rank) * Math.PI * 2; ob.add(part(G.ico(0.024, 0), trim, { pos: [Math.cos(a) * 0.15, (i - 1) * 0.06, Math.sin(a) * 0.15], outline: false, metal: 0.8, rough: 0.2 })); }
          ob.position.y = 0.5;
          out.spin.push(ob);
          add(ob);
        }
      }
      break;
    }
    case 'astrolabe': {
      // Астролябия: лимб с делениями, вращающиеся кольца-орбиты и планеты вокруг светящегося солнца
      grip(-0.14, 0.12, 0.036);
      T(lathe('asneck', [[0.034, 0.12], [0.055, 0.16], [0.03, 0.2], [0.04, 0.24]], 12), [0, 0, 0]);
      const R = 0.215 + rank * 0.012;
      const cy = 0.26 + R;
      T(G.torus(R, 0.024, Math.PI * 2, 8, 40), [0, cy, 0], undefined, [1, 1, 0.7]);
      C(G.torus(R * 0.9, 0.009, Math.PI * 2, 5, 40), 0x3a2a18, [0, cy, 0], undefined, undefined, { metal: 0.5, rough: 0.5 });
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const big = i % 6 === 0; T(G.box(0.008, big ? 0.05 : 0.026, 0.02), [Math.sin(a) * R * 0.95, cy + Math.cos(a) * R * 0.95, 0.008], [0, 0, -a]); }
      for (const a of [0, Math.PI / 2, -Math.PI / 2]) T(plate('asfleur', [[0, 0.09], [0.022, 0.05], [0.05, 0.055], [0.026, 0.02], [0.03, 0], [-0.03, 0], [-0.026, 0.02], [-0.05, 0.055], [-0.022, 0.05]], 0.02, 0.006), [Math.sin(a) * R * 1.06, cy + Math.cos(a) * R * 1.06, 0], [0, 0, -a]);
      const sc = rank === 0 ? 0xffd070 : glowCol;
      const sun = E(G.ico(0.055 + rank * 0.004, 1), sc, [0, cy, 0], undefined, undefined, 1.1);
      out.glow.push(sun);
      for (let k = 0; k <= Math.min(2, rank); k++) {
        const o = new THREE.Group();
        o.userData.anim = true;
        const rr = R * (0.8 - k * 0.2);
        o.add(part(G.torus(rr, 0.009, Math.PI * 2, 5, 32), k % 2 ? 0xd8dee4 : trim, { rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9, rough: 0.25 }));
        o.add(part(G.sphere(0.028 - k * 0.004, 10, 8), [0x5a9ad0, 0xc86a3a, 0x8a5ac8][k], { pos: [rr, 0, 0], outline: false, rough: 0.4 }));
        o.add(part(G.sphere(0.017, 8, 6), 0xf0e8d0, { pos: [-rr * 0.7, 0, rr * 0.7], outline: false, rough: 0.4 }));
        o.position.y = cy;
        o.rotation.set(0.5 + k * 0.9, 0, 0.3 - k * 0.7);
        out.spin.push(o);
        add(o);
      }
      // Стрелка-алидада
      T(plate('asalid', [[-0.012, -0.18], [0.012, -0.18], [0.014, 0.12], [0.03, 0.12], [0, 0.19], [-0.03, 0.12], [-0.014, 0.12]], 0.01, 0.003), [0, cy, 0.03], [0, 0, 0.7]);
      break;
    }
    case 'harpbow': {
      // Лук-арфа: глубокая рама с завитками на концах; внутри — ряд коротких струн
      const H = 0.6;
      const limbCol = [WOOD, 0x8a5a30, 0x4a5a8a, 0xf0e4c8, 0x5a1418][rank];
      const lg = new THREE.Group();
      const X = (k: number) => 0.13 + 0.05 * Math.sin(k * Math.PI) - 0.13 * k * k;
      for (const s of [-1, 1]) {
        const outer: V3[] = [];
        for (let i = 0; i <= 8; i++) { const k = i / 8; outer.push([X(k), s * k * H, 0]); }
        // Завиток на конце плеча
        const curl: V3[] = [];
        for (let i = 0; i <= 8; i++) { const a = (i / 8) * 4.4; const r = 0.085 - i * 0.0072; curl.push([0.085 + Math.cos(Math.PI + a) * r, s * (H - 0.004 + Math.sin(a) * r), 0]); }
        const LM = { outline: false as const, map: rank <= 1 ? woodTex() : undefined, rough: rank <= 1 ? 0.7 : 0.35, metal: rank >= 2 ? 0.45 : 0 };
        lg.add(part(tube(`hblimb${s}`, outer, 0.038, 0.02, 9, 24, 0.62), limbCol, LM));
        lg.add(part(tube(`hbcurl${s}`, curl, 0.02, 0.009, 7, 22, 0.7), limbCol, LM));
        // Внутренняя дуга-резонатор и струны арфы между дугами
        const inner: V3[] = [[0.12, s * 0.1, 0], [0.045, s * 0.2, 0], [0.012, s * 0.34, 0], [0.04, s * 0.5, 0]];
        lg.add(part(tube(`hbinner${s}`, inner, 0.016, 0.009, 6, 18), trim, { outline: false, metal: 0.85, rough: 0.3 }));
        const c = new THREE.CatmullRomCurve3(inner.map((v) => new THREE.Vector3(...v)));
        for (let i = 1; i <= 5; i++) {
          const p = c.getPointAt(i / 5.6);
          const k = Math.abs(p.y) / H;
          const len = X(k) - p.x;
          lg.add(part(G.cyl(0.003, 0.003, len, 3), rank >= 2 ? glowCol : 0xf0e6cc, { pos: [p.x + len / 2, p.y, 0], rot: [0, 0, Math.PI / 2], outline: false, metal: 0.4, rough: 0.2 }));
        }
        if (rank >= 2) for (let i = 0; i < 3; i++) lg.add(part(plate('hbleaf', [[0, 0], [0.03, 0.03], [0.026, 0.09], [0, 0.13], [-0.02, 0.07]], 0.012, 0.004), rank >= 4 ? 0xff7a3a : trim, { pos: [X(0.3 + i * 0.22) + 0.02, s * (0.3 + i * 0.22) * H, 0], rot: [0, 0, s > 0 ? -0.9 : -Math.PI + 0.9], outline: false, metal: 0.85, rough: 0.3 }));
      }
      const str = new THREE.Mesh(G.cyl(0.005, 0.005, H * 2 + 0.02, 4), rank >= 3 ? glow(rank >= 4 ? 0xff6a5a : 0xfff0a0, 1, false) : toon(0xf5f0e0));
      str.name = 'bowstring';
      str.userData.noBake = true;
      str.userData.tips = [0, H];
      lg.add(str);
      lg.add(part(G.cyl(0.042, 0.042, 0.22, 10), leather, { pos: [0.13, 0, 0], outline: false, rough: 0.85 }));
      lg.add(part(wrap(0.044, -0.1, 0.1, 6, 0.008), 0x2a1a10, { pos: [0.13, 0, 0], outline: false }));
      for (const y of [-0.11, 0.11]) lg.add(part(G.torus(0.044, 0.01, Math.PI * 2, 4, 12), trim, { pos: [0.13, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, metal: 0.9 }));
      if (rank >= 1) lg.add(gem(glowCol, 0.032, [0.178, 0, 0], out));
      lg.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      add(lg);
      break;
    }
    case 'repeater': {
      // Многозарядный арбалет: короткая ложа, две дуги одна над другой, короб с болтами и рычаг взвода
      Wd(loft('repstock2', [[-0.4, -0.065, 0.06, 0.14], [-0.38, -0.06, 0.09, 0.17], [-0.29, -0.046, 0.09, 0.14], [-0.18, -0.02, 0.074, 0.096], [-0.08, 0.0, 0.06, 0.074], [0.04, 0.0, 0.066, 0.08], [0.12, -0.004, 0.09, 0.1], [0.36, 0.0, 0.088, 0.092], [0.48, 0.0, 0.082, 0.086], [0.5, 0.0, 0.06, 0.06]], 16), [0, 0, 0], [-Math.PI / 2, 0, Math.PI], undefined, [0x84552f, 0x5a3a24, 0x3e3030, 0x74301e, 0x2a1618][rank]);
      D(G.box(0.088, 0.16, 0.02), [0, -0.055, -0.385], [0.25, 0, 0]);
      for (const [y, z, w0] of [[0.02, 0.5, 0.32], [0.075, 0.44, 0.26]] as const) {
        const prod: V3[] = [];
        for (let i = 0; i <= 8; i++) { const x = -w0 + (i / 8) * 2 * w0; prod.push([x, 0, z - 0.13 * (x / w0) ** 2]); }
        S(tube(`repprod${w0}`, prod, 0.02, 0.02, 7, 20, 0.6), [0, y, 0]);
        for (const s of [-1, 1]) {
          T(G.sphere(0.02, 6, 4), [s * w0, y, z - 0.13]);
          C(tube(`repstr${s}${w0}`, [[s * w0, y + 0.02, z - 0.13], [0, y + 0.03, 0.1]], 0.004, 0.004, 3, 1), 0xf5f0e0, [0, 0, 0]);
        }
      }
      T(G.box(0.1, 0.12, 0.05), [0, 0.04, 0.485]);
      // Короб с болтами: видны ряды древков и наконечников
      const bx = rank >= 2 ? darkSteel : 0x5a3a22;
      C(block(0.1, 0.17, 0.3, 0.012), bx, [0, 0.175, 0.2], undefined, undefined, rank >= 2 ? { metal: 0.85, rough: 0.35 } : { rough: 0.7 });
      for (const y of [0.115, 0.235]) T(G.box(0.108, 0.018, 0.31), [0, y, 0.2]);
      for (let i = 0; i < 3; i++) S(G.cone(0.02, 0.07, 4), [0, 0.13 + i * 0.045, 0.375], [Math.PI / 2, 0, 0]);
      // Рычаг взвода сверху назад
      const lever = part(tube('replever', [[0, 0.24, 0.12], [0, 0.31, 0.0], [0, 0.29, -0.14], [0, 0.24, -0.2]], 0.016, 0.02, 6, 14), darkSteel, { outline: false, metal: 0.85, rough: 0.35 });
      add(lever);
      T(G.sphere(0.028, 8, 6), [0, 0.235, -0.21]);
      D(G.box(0.014, 0.012, 0.18), [0, -0.055, -0.04], [-0.2, 0, 0]);
      if (rank >= 1) for (const s of [-1, 1]) T(plate('repwing', [[0, 0], [0.12, 0.02], [0.2, 0.09], [0.08, 0.06], [0, 0.05]], 0.012, 0.004), [s * 0.05, 0.02, 0.3], [0, s > 0 ? -0.5 : Math.PI + 0.5, 0]);
      if (rank >= 2) { add(gem(glowCol, 0.032, [0.056, 0.175, 0.2], out)); add(gem(glowCol, 0.032, [-0.056, 0.175, 0.2], out)); }
      if (rank >= 3) for (const s of [-1, 1]) E(G.box(0.006, 0.012, 0.26), glowCol, [s * 0.054, 0.205, 0.2], undefined, undefined, 1.2);
      break;
    }
    case 'chakrams': {
      // Метательный круг: хват у нижней дуги, острая кромка, у эпических и выше — серпы-лепестки по краю
      const R = 0.24 + rank * 0.012;
      const cy = R * 0.94;
      const ringSpec = (wi: number, wo: number, th: number, f?: number): BladeSpec => ({
        c: (u) => [Math.cos(u * Math.PI * 2) * R * 0.82, cy + Math.sin(u * Math.PI * 2) * R * 0.82],
        wl: () => wi, wr: () => wo, th, back: true, closed: true, segs: 40, bevel: 0.42,
        fuller: f ? [-1, 3, f] : undefined,
        tint: rank >= 4 ? [0.3, 0.08, 0.07] : rank === 3 ? [1.05, 0.72, 0.22] : [0.3, 0.36, 0.34],
      });
      if (rank === 0) {
        // Каменный круг: сколотая кромка, верёвка у хвата, вырезанные бороздки
        add(part(forged('chstone2', ringSpec(R * 0.2, R * 0.2, 0.06)), 0x9a968c, { outline: false, vertexColors: true, rough: 0.95 }));
        for (const z of [-1, 1]) C(G.torus(R * 0.8, 0.005, Math.PI * 2, 4, 40), 0x5a564e, [0, cy, z * 0.028], undefined, undefined, { rough: 1 });
        L(wrap(0.036, -0.07, 0.07, 6, 0.012), [0, 0.035, 0], [0, 0, Math.PI / 2]);
      } else {
        F(forged(`chring${rank}`, ringSpec(R * 0.1, R * 0.18, 0.04, 0.03)));
        T(G.torus(R * 0.72, 0.012, Math.PI * 2, 6, 40), [0, cy, 0]);
        const n = rank >= 3 ? 8 : 6;
        if (rank >= 2) for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.4;
          if (Math.sin(a) < -0.85) continue;
          F(forged('chfang2', { c: (u) => [0.09 * u * u, -0.02 + 0.13 * u], wl: (u) => 0.042 * (1 - Math.pow(u, 1.3)), wr: (u) => 0.036 * (1 - Math.pow(u, 1.6)), th: 0.026, bevel: 0.45, segs: 10 }), [Math.cos(a) * R * 0.93, cy + Math.sin(a) * R * 0.93, 0], [0, 0, a - Math.PI / 2]);
        }
        E(G.torus(R * 0.82, 0.0125, Math.PI * 2, 5, 40), rank >= 2 ? glowCol : 0x6a9aff, [0, cy, 0], undefined, undefined, 1.1);
        // Перекладина-рукоять внизу кольца
        L(lathe('chgrip', [[0.026, -0.1], [0.033, -0.05], [0.033, 0.05], [0.026, 0.1]], 10), [0, 0.02, 0], [0, 0, Math.PI / 2]);
        L(wrap(0.034, -0.085, 0.085, 6, 0.008), [0, 0.02, 0], [0, 0, Math.PI / 2], undefined, 0x2a1a10);
        if (rank >= 3) {
          // Солнце-звезда в центре, вращается
          const st = new THREE.Group();
          st.userData.anim = true;
          st.userData.spinAxis = 'z';
          const star: Pt[] = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; const r = i % 2 ? 0.045 : 0.12; return [Math.sin(a) * r, Math.cos(a) * r] as Pt; });
          st.add(part(plate('chstar', star, 0.014, 0.004), trim, { outline: false, metal: 0.9, rough: 0.25 }));
          st.position.y = cy + 0.03;
          out.spin.push(st);
          add(st);
          add(gem(glowCol, 0.036, [0, cy + 0.03, 0.014], out));
        }
      }
      break;
    }
    case 'katars': {
      // Катар: поперечный хват в кулаке, стойки вдоль предплечья, широкий клинок продолжает кисть
      L(G.cyl(0.024, 0.024, 0.13, 10), [0, 0.02, 0], [0, 0, Math.PI / 2]);
      for (const y of [-0.004, 0.044]) L(G.cyl(0.013, 0.013, 0.13, 8), [0, y, 0.0], [0, 0, Math.PI / 2], undefined, 0x2a1a10);
      for (const s of [-1, 1]) D(tube(`katbar${s}`, [[s * 0.075, -0.24, 0.01], [s * 0.078, -0.05, 0.0], [s * 0.076, 0.1, 0]], 0.014, 0.018, 6, 12, 0.6), [0, 0, 0]);
      T(plate('katguard', [[-0.12, 0.0], [0.12, 0.0], [0.15, 0.05], [0.08, 0.07], [-0.08, 0.07], [-0.15, 0.05]], 0.05, 0.012), [0, 0.08, 0]);
      const len = 0.44 + rank * 0.05;
      const o = spec(0.13, len, 0.165 + rank * 0.008, 0.044, { taper: 0.36, tip: 0.24, fuller: [0.03, 0.62, 0.046] });
      F(forged(`katar${rank}`, o));
      if (rank >= 2) E(edgeWire(`katar${rank}`, o, 'LR', 0.0055), glowCol, [0, 0, 0], undefined, undefined, 1.1);
      if (rank >= 2) for (const s of [-1, 1]) {
        // Боковые лезвия расходятся трезубцем
        const kl = rank >= 3 ? 1.25 : 0.95;
        F(forged(`katside2${kl}`, { c: (u) => [0.02 + 0.13 * kl * Math.sin(u * 1.9) - 0.03 * u, 0.02 + 0.24 * kl * u * (0.55 + 0.45 * u)], wl: (u) => 0.028 * (1 - Math.pow(u, 1.6)), wr: (u) => 0.036 * (1 - Math.pow(u, 1.9)), th: 0.03, bevel: 0.4, segs: 14 }), [s * 0.08, 0.12, 0], [0, s < 0 ? Math.PI : 0, 0]);
      }
      runes(0.19, 0.13 + len * 0.52, 3, 0.0095, 0.026);
      if (rank >= 1) add(gem(rank === 1 ? 0x6a9aff : glowCol, 0.03, [0, 0.115, 0.03], out));
      break;
    }
    case 'lantern': {
      // Посох-крюк с фонарём душ: фонарь висит и качается (userData.swing)
      Wd(tube('lanshaft', [[0, -0.28, 0], [0.012, 0.2, 0.004], [-0.01, 0.7, -0.006], [0.0, 1.12, 0], [0.02, 1.36, 0], [0.1, 1.54, 0], [0.23, 1.56, 0], [0.3, 1.46, 0], [0.28, 1.37, 0]], 0.044, 0.016, 9, 40), [0, 0, 0], undefined, undefined, [WOOD, 0x5a3a26, 0x3a2a4a, 0xe8dcc0, 0x2a1216][rank]);
      grip(-0.05, 0.15, 0.048);
      D(lathe('lanfoot', [[0, -0.38], [0.026, -0.34], [0.046, -0.26], [0.044, -0.2]], 10), [0, 0, 0]);
      for (const y of [0.5, 1.0, 1.24]) T(G.torus(0.044 - (y - 0.5) * 0.012, 0.011, Math.PI * 2, 5, 14), [y > 1.1 ? 0.012 : -0.004, y, 0], [Math.PI / 2, 0, 0]);
      if (rank >= 1) for (const [x, y, r0] of [[0.05, 1.5, 0.7], [0.15, 1.58, 0.1], [0.02, 1.38, 1.2]] as const) T(plate('lanleaf', [[0, 0], [0.022, 0.03], [0.016, 0.08], [0, 0.11], [-0.016, 0.08], [-0.022, 0.03]], 0.01, 0.003), [x, y, 0], [0, 0, r0]);
      const lc = [0xffb850, 0x7af0ff, 0xb87aff, 0xffe08a, 0xff4a2a][rank];
      const sw = new THREE.Group();
      sw.userData.anim = true;
      sw.position.set(0.28, 1.36, 0);
      const fr = rank === 0 ? 0x3a3634 : rank >= 4 ? 0x2a1014 : trim;
      const FM = { outline: false as const, metal: 0.85, rough: 0.35 };
      for (let i = 0; i < 2; i++) sw.add(part(G.torus(0.02, 0.007, Math.PI * 2, 4, 10), fr, { pos: [0, -0.015 - i * 0.036, 0], rot: [0, i ? Math.PI / 2 : 0, 0], ...FM }));
      sw.add(part(lathe('lantop', [[0.13, -0.165], [0.125, -0.15], [0.06, -0.1], [0.03, -0.075], [0.012, -0.065]], 6), fr, { ...FM }));
      sw.add(part(lathe('lanbot', [[0.05, -0.43], [0.1, -0.41], [0.115, -0.385], [0.105, -0.37]], 6), fr, { ...FM }));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; sw.add(part(G.cyl(0.008, 0.008, 0.22, 4), fr, { pos: [Math.cos(a) * 0.106, -0.27, Math.sin(a) * 0.106], ...FM })); }
      const fl = new THREE.Mesh(lathe('lanflame', [[0, -0.085], [0.05, -0.05], [0.062, -0.01], [0.04, 0.05], [0.012, 0.1], [0, 0.115]], 12), toon(lc, { emissive: lc, emissiveIntensity: 1.2 }));
      fl.position.y = -0.28;
      sw.add(fl);
      out.glow.push(fl);
      // Лик духа в пламени
      for (const s of [-1, 1]) sw.add(part(G.sphere(0.012, 6, 4), 0x1a1020, { pos: [s * 0.02, -0.265, 0.054], scale: [1, 1.5, 0.6], outline: false }));
      if (rank >= 2) sw.add(part(G.cone(0.03, 0.1, 6), fr, { pos: [0, -0.48, 0], rot: [Math.PI, 0, 0], ...FM }));
      add(sw);
      w.userData.swing = sw;
      w.userData.swingLen = 0.32;
      break;
    }
    case 'drum': {
      // Шаманский бубен: обечайка, натянутая кожа с росписью, перья и бубенцы. Колотушка — 'drumstick' в другой руке
      const R = 0.27 + rank * 0.012;
      const cy = 0.1;
      const g = new THREE.Group();
      const P = (geo: THREE.BufferGeometry, col: number, pos: V3, rot?: V3, o: { metal?: number; rough?: number; map?: THREE.Texture } = {}) => g.add(part(geo, col, { pos, rot, outline: false, ...o }));
      const skin = [0xe0cda4, 0xe8dcc0, 0xc8b8d8, 0xfff0d0, 0x8a2a22][rank];
      const paint = [0x7a4a2a, 0x2a6a9a, 0x6a2ab0, 0xc08a1a, 0x1a080a][rank];
      P(G.cyl(R, R, 0.1, 28), [0x9a7a54, 0x7a4a2a, 0x3a2a4a, 0x8a5a20, 0x2a1014][rank], [0, 0, 0], [Math.PI / 2, 0, 0], { map: woodTex(), rough: 0.7 });
      P(lathe(`drskin${rank}`, [[R * 1.01, -0.025], [R * 1.0, 0], [R * 0.9, 0.012], [0, 0.016]], 28), skin, [0, 0, 0.045], [Math.PI / 2, 0, 0], { rough: 0.85 });
      for (const z of [-0.05, 0.045]) P(G.torus(R * 1.015, 0.013, Math.PI * 2, 5, 34), rank >= 2 ? trim : 0x4a2e1a, [0, 0, z], undefined, rank >= 2 ? { metal: 0.85, rough: 0.3 } : {});
      // Роспись: солнце-спираль, зверь-звезда по кругу, точки
      P(G.torus(0.07, 0.009, Math.PI * 2, 4, 24), paint, [0, 0, 0.06]);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; P(plate('drray', [[-0.012, 0], [0.012, 0], [0, 0.06]], 0.006, 0.001), paint, [Math.sin(a) * 0.085, Math.cos(a) * 0.085, 0.06], [0, 0, -a]); }
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; P(G.sphere(0.01, 5, 4), i % 2 ? paint : 0xc84a2a, [Math.sin(a) * R * 0.82, Math.cos(a) * R * 0.82, 0.058]); }
      const rc = rank === 0 ? 0x7af0ff : glowCol;
      const core = new THREE.Mesh(G.sphere(0.03, 10, 8), toon(rc, { emissive: rc, emissiveIntensity: 1.1 }));
      core.position.z = 0.062;
      core.scale.z = 0.5;
      g.add(core);
      out.glow.push(core);
      // Перья и бубенцы по нижнему краю
      const fc = [0xe94b3c, 0xf4f0e8, 0x2ab8c8];
      for (let i = 0; i < 3 + Math.min(2, rank); i++) {
        const a = Math.PI + (i - (2 + Math.min(2, rank)) / 2) * 0.38;
        const [x, y] = [Math.sin(a) * R * 1.03, Math.cos(a) * R * 1.03];
        P(plate('feather', [[0, 0], [0.025, 0.04], [0.03, 0.12], [0.012, 0.2], [0, 0.22], [-0.012, 0.2], [-0.03, 0.12], [-0.025, 0.04]], 0.006, 0.002), rank >= 4 ? [0x1a0a0c, 0xc02a1a][i % 2] : fc[i % 3], [x, y - 0.02, 0.0], [0, 0, Math.PI - (a - Math.PI) * 0.6]);
        P(G.sphere(0.018, 8, 6), trim, [x * 0.98, y - 0.01, 0.05], undefined, { metal: 0.85, rough: 0.25 });
      }
      if (rank >= 3) for (const s of [-1, 1]) P(tube(`drhorn${s}`, [[s * R * 0.7, R * 0.75, 0], [s * R * 1.1, R * 1.05, 0], [s * R * 1.05, R * 1.55, 0.02]], 0.032, 0.005, 7, 14), rank >= 4 ? 0x1a0a0c : 0xe8dcc0, [0, 0, 0], undefined, { rough: 0.5 });
      g.position.set(0, cy, 0.03);
      add(g);
      // Крестовина-ручка с обратной стороны
      L(G.cyl(0.022, 0.022, R * 1.9, 8), [0, cy, -0.035], [0, 0, 0]);
      L(G.cyl(0.018, 0.018, R * 1.9, 8), [0, cy, -0.035], [0, 0, Math.PI / 2]);
      break;
    }
    case 'drumstick': {
      // Колотушка бубна: гнутая ручка и меховая голова
      Wd(tube('dsk', [[0, -0.12, 0], [0.01, 0.1, 0], [0, 0.3, 0.02]], 0.022, 0.018, 7, 12), [0, 0, 0]);
      L(wrap(0.024, -0.1, 0.04, 4, 0.007), [0, 0, 0]);
      C(G.sphere(0.062, 12, 9), rank >= 4 ? 0x8a1a1a : 0xd8c4a0, [0, 0.34, 0.02], undefined, [1, 1.25, 1], { rough: 0.95 });
      T(G.torus(0.034, 0.01, Math.PI * 2, 5, 12), [0, 0.275, 0.018], [Math.PI / 2, 0, 0]);
      break;
    }
    case 'gauntlets': {
      // Латная лапа: раструб до локтя, пластины на кисти, стальные пальцы с короткими когтями
      const st = rank === 0 ? 0x6a4a34 : rank >= 4 ? 0x4a1c1a : steelCol;
      const GM = rank === 0 ? { rough: 0.85 } : { metal: 0.8, rough: 0.32, map: metalTex() };
      const P = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, st, { pos, rot, scale, outline: false, side: THREE.DoubleSide, ...GM }));
      P(lathe('gacuff', [[0.098, -0.23], [0.09, -0.19], [0.076, -0.09], [0.074, -0.02], [0.078, 0.02]], 18), [0, 0, 0]);
      C(G.sphere(0.09, 14, 10), 0x7a7e84, [0, -0.218, 0], undefined, [1, 0.5, 1], { rough: 0.95 });
      T(G.torus(0.098, 0.01, Math.PI * 2, 5, 22), [0, -0.228, 0], [Math.PI / 2, 0, 0]);
      for (const y of [-0.15, -0.06]) (rank === 0 ? L : T)(G.torus(y < -0.1 ? 0.085 : 0.077, 0.008, Math.PI * 2, 4, 20), [0, y, 0], [Math.PI / 2, 0, 0]);
      // Кулак-пластина и три ламы на тыльной стороне
      P(block(0.155, 0.12, 0.11, 0.03), [0, 0.065, 0.005]);
      for (let i = 0; i < 3; i++) P(lathe('galame', [[0.078, 0], [0.086, 0.022], [0.075, 0.05]], 14, -1.15, 2.3), [0, -0.01 + i * 0.042, 0.0], undefined, [1.02, 1, 0.98 - i * 0.05]);
      for (let i = 0; i < 4; i++) {
        const x = (i - 1.5) * 0.041;
        const cl = 0.13 + rank * 0.02 + (i === 1 || i === 2 ? 0.03 : 0);
        P(G.cyl(0.021, 0.024, 0.07, 8), [x, 0.145, 0.022], [-0.22, 0, 0]);
        P(G.sphere(0.024, 8, 6), [x, 0.12, 0.036]);
        add(part(tube(`gaclaw2${cl.toFixed(2)}`, [[0, 0, 0], [0, cl * 0.55, -cl * 0.13], [0, cl * 0.95, -cl * 0.55]], 0.019, 0.003, 6, 12, 0.6), rank === 0 ? 0xe0d4b8 : edgeCol, { pos: [x, 0.172, 0.016], outline: false, metal: rank === 0 ? 0 : 0.6, rough: 0.25 }));
      }
      // Шипы на раструбе и эмаль
      if (rank >= 1) for (const a of [-0.6, 0, 0.6]) T(G.cone(0.02, 0.07 + rank * 0.012, 6), [Math.sin(a) * 0.088, -0.13, Math.cos(a) * 0.088], [Math.PI / 2 - 0.5, 0, 0].map((v, k) => (k === 1 ? 0 : k === 2 ? -Math.sin(a) * 0.9 : v)) as V3);
      if (rank >= 2) { add(gem(glowCol, 0.03, [0, 0.03, 0.088], out)); for (const s of [-1, 1]) E(tube(`gavein${s}`, [[s * 0.018, 0.0, 0.086], [s * 0.038, -0.05, 0.069], [s * 0.032, -0.13, 0.077], [s * 0.045, -0.2, 0.084]], 0.006, 0.004, 4, 12), glowCol, [0, 0, 0], undefined, undefined, 1); }
      break;
    }
    case 'boneclubs': {
      // Парные палицы: кость с суставом-навершием, обмотка; редкие — шипы, выше — резьба и бивни
      const bone = [0xd8ccb0, 0x8a6a48, 0xe0d4bc, 0xf4e2b0, 0x3a1a1c][rank];
      const BM = rank === 1 ? { map: woodTex(), rough: 0.75 } : { rough: 0.6 };
      const P = (geo: THREE.BufferGeometry, pos: V3, rot?: V3, scale?: V3) => add(part(geo, bone, { pos, rot, scale, outline: false, ...BM }));
      const H = 0.6 + rank * 0.03;
      P(lathe(`bcshaft${rank}`, [[0.03, -0.16], [0.036, 0.0], [0.036, H * 0.35], [0.05, H * 0.7], [0.085, H], [0.07, H + 0.08], [0, H + 0.1]], 12), [0, 0, 0]);
      if (rank === 0) for (const s of [-1, 1]) {
        P(G.sphere(0.058, 12, 9), [s * 0.066, H + 0.06, 0], undefined, [1, 0.9, 1]);
        P(G.sphere(0.034, 8, 6), [s * 0.03, -0.18, 0]);
      } else if (rank >= 2) {
        // Навершие — звериный череп мордой вперёд, с клыками
        P(G.sphere(0.115, 16, 12), [0, H + 0.1, -0.02], undefined, [0.95, 0.95, 1.1]);
        P(lathe('bcsnout', [[0.082, 0], [0.074, 0.06], [0.056, 0.12], [0.04, 0.15], [0, 0.155]], 12), [0, H + 0.075, 0.05], [Math.PI / 2, 0, 0], [1, 1, 0.8]);
        P(block(0.09, 0.035, 0.13, 0.012), [0, H - 0.005, 0.08], [0.16, 0, 0]);
        const eye = rank >= 4 ? 0xff5a2a : rank >= 3 ? 0xffc83a : 0xb87aff;
        for (const s of [-1, 1]) {
          C(G.sphere(0.034, 8, 6), 0x1a1214, [s * 0.056, H + 0.12, 0.072], undefined, [1, 0.85, 0.6]);
          E(G.sphere(0.014, 6, 5), eye, [s * 0.057, H + 0.12, 0.092], undefined, undefined, 1.2);
          C(G.cone(0.013, 0.06, 6), 0xfaf4e4, [s * 0.034, H + 0.012, 0.17], [Math.PI, 0, 0]);
          C(G.sphere(0.01, 5, 4), 0x1a1214, [s * 0.016, H + 0.095, 0.198]);
        }
      }
      grip(-0.12, 0.12, 0.04);
      const n = [0, 9, 6, 8, 9][rank];
      for (let i = 0; i < n; i++) {
        const a = i * 2.4;
        const y = H * 0.72 + ((i % 3) / 3) * 0.2;
        const m = part(G.cone(0.02 + rank * 0.002, 0.08 + rank * 0.015, 6), rank === 1 ? 0x9aa0a8 : rank >= 4 ? 0xff8a4a : rank === 3 ? trim : 0x5a5662, { outline: false, metal: rank === 2 ? 0.7 : 0.6, rough: 0.35 });
        const r = 0.085;
        m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), 0.25, Math.sin(a)).normalize());
        add(m);
      }
      if (rank >= 1) for (const y of [H * 0.6, H * 0.95]) T(G.torus(y > H * 0.8 ? 0.088 : 0.05, 0.013, Math.PI * 2, 5, 18), [0, y, 0], [Math.PI / 2, 0, 0]);
      if (rank === 0) L(wrap(0.045, H * 0.42, H * 0.6, 4, 0.01), [0, 0, 0], undefined, undefined, 0x8a6a42);
      runes(H * 0.3, H * 0.62, 3, 0.045, 0.02);
      if (rank >= 3) for (const s of [-1, 1]) add(part(tube(`bctusk${s}`, [[s * 0.08, H + 0.15, -0.03], [s * 0.18, H + 0.17, -0.04], [s * 0.23, H + 0.26, -0.01], [s * 0.19, H + 0.38, 0.05]], 0.036, 0.004, 7, 14), rank >= 4 ? 0x1a0a0c : 0xfaf2dc, { outline: false, rough: 0.35 }));
      break;
    }
    case 'multigun': {
      // Картечница: связка стволов, барабан с патронами, латунный котёл и рукоять-кривошип
      const brass = rank >= 4 ? 0xc05a2c : rank >= 2 ? GOLD : 0xc8a24a;
      const len = 0.62 + rank * 0.02;
      const n = rank === 0 ? 2 : rank === 1 ? 3 : rank === 2 ? 5 : 6;
      Wd(loft('mgstock2', [[-0.43, -0.07, 0.08, 0.165], [-0.41, -0.068, 0.1, 0.185], [-0.33, -0.06, 0.1, 0.155], [-0.22, -0.042, 0.082, 0.11], [-0.11, -0.03, 0.068, 0.08], [0, -0.02, 0.095, 0.1], [0.12, -0.02, 0.1, 0.09], [0.22, -0.02, 0.085, 0.07], [0.25, -0.018, 0.04, 0.03]], 16), [0, 0, 0], undefined, undefined, [0x84552f, 0x633a22, 0x46302e, 0x74301e, 0x2a1618][rank]);
      C(loft('mgbutt', [[-0.012, 0, 0.08, 0.17], [0, 0, 0.106, 0.196], [0.018, 0.002, 0.106, 0.192], [0.026, 0.002, 0.092, 0.18]], 16), brass, [0, -0.432, -0.07], undefined, undefined, { metal: 0.9, rough: 0.3 });
      // Стволы на общем вале — своя группа: проворачиваются при выстреле
      const br = new THREE.Group();
      br.userData.anim = true;
      const rr = n === 2 ? 0.034 : 0.05;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (n === 2 ? 0 : Math.PI / 2);
        br.add(part(lathe('mgbarrel', [[0.032, 0], [0.028, 0.05], [0.026, 0.5], [0.034, 0.56], [0.034, 0.6], [0.016, 0.6]], 12), rank >= 4 ? 0x4a2a2c : rank >= 3 ? 0xc89a4a : rank >= 1 ? steelCol : 0x6a6e76, { pos: [Math.cos(a) * rr, 0, Math.sin(a) * rr], scale: [1, len / 0.6, 1], outline: false, metal: 0.85, rough: 0.32, side: THREE.DoubleSide }));
        br.add(part(G.sphere(0.017, 8, 6), 0x0c0b0d, { pos: [Math.cos(a) * rr, len - 0.004, Math.sin(a) * rr], scale: [1, 0.4, 1], outline: false }));
      }
      for (const y of [0.16, len * 0.62, len - 0.05]) br.add(part(G.cyl(rr + 0.036, rr + 0.036, 0.024, 18), darkSteel, { pos: [0, y, 0], outline: false, metal: 0.85, rough: 0.35 }));
      br.position.set(0, 0.1, 0.055);
      add(br);
      w.userData.barrels = br;
      // Казённик, барабан магазина, курок
      D(lathe('mgbreech', [[0.05, -0.06], [0.1, -0.04], [0.112, 0.03], [0.108, 0.11], [0.09, 0.13]], 18), [0, 0, 0.055]);
      C(G.torus(0.112, 0.012, Math.PI * 2, 5, 22), brass, [0, 0.03, 0.055], [Math.PI / 2, 0, 0], undefined, { metal: 0.9, rough: 0.3 });
      if (rank >= 1) { C(G.cyl(0.085, 0.085, 0.1, 18), brass, [0, 0.04, 0.2], undefined, undefined, { metal: 0.9, rough: 0.32 }); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; C(G.sphere(0.014, 6, 4), 0x8a3a22, [Math.cos(a) * 0.06, 0.092, 0.2 + Math.sin(a) * 0.06], undefined, undefined, { metal: 0.6, rough: 0.35 }); } }
      D(tube('gunguard', [[0, 0.02, -0.045], [0, 0.005, -0.082], [0, -0.04, -0.098], [0, -0.085, -0.088], [0, -0.1, -0.066], [0, -0.13, -0.066]], 0.0085, 0.006, 6, 24, 1.8), [0, 0, 0]);
      D(tube('guntrig', [[0, -0.03, -0.045], [0, -0.038, -0.068], [0, -0.028, -0.084]], 0.007, 0.005, 6, 8), [0, 0, 0]);
      // Кривошип сбоку
      D(tube('mgcrank', [[0.09, 0.02, 0.05], [0.15, 0.02, 0.05], [0.16, -0.06, 0.05]], 0.012, 0.012, 6, 10), [0, 0, 0]);
      C(G.sphere(0.026, 8, 6), brass, [0.17, -0.07, 0.05], undefined, undefined, { metal: 0.9, rough: 0.3 });
      if (rank >= 2) {
        // Паровой котёл с манометром и трубкой
        C(G.capsule(0.05, 0.13), brass, [-0.105, 0.0, 0.0], undefined, undefined, { metal: 0.9, rough: 0.28 });
        C(tube('mgpipe', [[-0.105, 0.11, 0.0], [-0.11, 0.2, 0.03], [-0.06, 0.27, 0.05]], 0.012, 0.012, 6, 12), 0xb8642a, [0, 0, 0], undefined, undefined, { metal: 0.85, rough: 0.3 });
        out.glow.push(E(G.sphere(0.02, 8, 6), glowCol, [-0.155, 0.01, 0.0], undefined, undefined, 1.2));
        add(gem(glowCol, 0.034, [0.055, -0.17, -0.03], out));
      }
      if (rank >= 4) for (const s of [-1, 1]) add(part(tube(`mgfang${s}`, [[s * 0.09, len + 0.0, 0.055], [s * 0.13, len + 0.08, 0.055], [s * 0.08, len + 0.17, 0.055]], 0.03, 0.004, 7, 12), 0xe8b08a, { outline: false, rough: 0.4 }));
      break;
    }
    case 'harpoon': {
      // Гарпунная пушка: труба, зазубренный гарпун в жерле, бухта троса и паровой клапан
      const brass = rank >= 4 ? 0xc05a2c : rank >= 2 ? GOLD : 0xc8a24a;
      Wd(loft('hpstock2', [[-0.43, -0.07, 0.07, 0.165], [-0.41, -0.068, 0.092, 0.182], [-0.33, -0.06, 0.092, 0.15], [-0.22, -0.042, 0.078, 0.108], [-0.11, -0.03, 0.066, 0.08], [0, -0.016, 0.088, 0.1], [0.16, -0.014, 0.09, 0.09], [0.32, -0.012, 0.074, 0.066], [0.35, -0.01, 0.03, 0.025]], 16), [0, 0, 0], undefined, undefined, [0x84552f, 0x633a22, 0x46302e, 0x74301e, 0x3a1618][rank]);
      C(loft('hpbutt', [[-0.012, 0, 0.07, 0.165], [0, 0, 0.098, 0.192], [0.018, 0.002, 0.098, 0.188], [0.026, 0.002, 0.085, 0.176]], 16), brass, [0, -0.432, -0.07], undefined, undefined, { metal: 0.9, rough: 0.3 });
      add(part(lathe('hptube', [[0.085, -0.06], [0.09, 0.0], [0.068, 0.05], [0.064, 0.42], [0.08, 0.46], [0.086, 0.52], [0.058, 0.53], [0.052, 0.4]], 18), rank >= 1 ? steelCol : 0x6a6e76, { pos: [0, 0.02, 0.055], outline: false, metal: 0.85, rough: 0.35, side: THREE.DoubleSide }));
      for (const y of [0.08, 0.26, 0.44]) C(G.torus(0.074, 0.013, Math.PI * 2, 5, 18), brass, [0, y, 0.055], [Math.PI / 2, 0, 0], undefined, { metal: 0.9, rough: 0.3 });
      // Сам гарпун: древко, острие с зубьями
      const hc = rank >= 4 ? 0xff8a5a : rank >= 3 ? trim : edgeCol;
      C(G.cyl(0.017, 0.017, 0.4, 8), 0x8a8e96, [0, 0.62, 0.055], undefined, undefined, { metal: 0.8, rough: 0.35 });
      C(plate(`hphead${rank >= 2}`, rank >= 2
        ? [[0, 0.34], [0.05, 0.2], [0.13, 0.06], [0.07, 0.08], [0.1, -0.03], [0.022, 0.03], [-0.022, 0.03], [-0.1, -0.03], [-0.07, 0.08], [-0.13, 0.06], [-0.05, 0.2]]
        : [[0, 0.28], [0.045, 0.15], [0.1, 0.02], [0.022, 0.07], [-0.022, 0.07], [-0.1, 0.02], [-0.045, 0.15]], 0.036, 0.013), hc, [0, 0.74, 0.055], undefined, undefined, { metal: 0.65, rough: 0.2 });
      // Бухта троса сбоку
      for (let i = 0; i < 4; i++) C(G.torus(0.075, 0.011, Math.PI * 2, 5, 20), i % 2 ? 0xc8a870 : 0xb08a54, [0.085 + i * 0.017, 0.02, 0.0], [0, Math.PI / 2, 0], undefined, { rough: 0.95 });
      D(G.cyl(0.035, 0.035, 0.1, 10), [0.11, 0.02, 0.0], [0, 0, Math.PI / 2]);
      C(tube('hprope', [[0.12, 0.09, 0.02], [0.14, 0.3, 0.06], [0.08, 0.5, 0.08], [0.02, 0.6, 0.07]], 0.01, 0.01, 5, 18), 0xc8a870, [0, 0, 0], undefined, undefined, { rough: 0.95 });
      D(tube('gunguard', [[0, 0.02, -0.045], [0, 0.005, -0.082], [0, -0.04, -0.098], [0, -0.085, -0.088], [0, -0.1, -0.066], [0, -0.13, -0.066]], 0.0085, 0.006, 6, 24, 1.8), [0, 0, 0]);
      D(tube('guntrig', [[0, -0.03, -0.045], [0, -0.038, -0.068], [0, -0.028, -0.084]], 0.007, 0.005, 6, 8), [0, 0, 0]);
      if (rank >= 1) { C(G.sphere(0.05, 12, 9), brass, [-0.08, 0.0, 0.05], undefined, undefined, { metal: 0.9, rough: 0.3 }); C(G.cyl(0.032, 0.032, 0.012, 14), 0xf0e8d8, [-0.128, 0.0, 0.05], [0, 0, Math.PI / 2]); }
      if (rank >= 2) { add(gem(glowCol, 0.036, [0, 0.86, 0.078], out)); for (const z of [-1, 1]) E(tube('hprune', [[0, 0.8, 0], [0.03, 0.85, 0], [0, 0.92, 0], [0, 1.0, 0]], 0.006, 0.004, 4, 10), glowCol, [0, 0, 0.055 + z * 0.019], undefined, undefined, 1.1); }
      if (rank >= 3) for (const s of [-1, 1]) C(plate('hpfin', [[0, 0], [0.08, 0.04], [0.16, 0.2], [0.07, 0.15], [0, 0.18]], 0.016, 0.005), trim, [s * 0.07, 0.24, 0.055], [0, s < 0 ? Math.PI : 0, 0], undefined, { metal: 0.9, rough: 0.28 });
      break;
    }
  }
  // Метка кончика оружия — откуда сыплются искры
  const box = new THREE.Box3().setFromObject(w);
  const tip = new THREE.Object3D();
  tip.position.set((box.min.x + box.max.x) / 2, box.max.y * 0.92, (box.min.z + box.max.z) / 2);
  // У кистеня след тянется за шаром, а не за рукоятью
  if (tpl === 'flail') {
    tip.position.set(0, -0.36, 0);
    (w.userData.swing as THREE.Object3D).add(tip);
  } else if (w.userData.tipAt) {
    tip.position.set(...(w.userData.tipAt as V3));
    (tpl === 'purse' ? (w.userData.swing as THREE.Object3D) : w).add(tip);
  } else w.add(tip);
  w.userData.tip = tip;
  return w;
}

// ------------------------------------------------------------------ натяжение лука (герой-лучник и скелет-лучник)

/** Тетива, её половины при натяжении и стрела на полочке. */
export interface BowDraw {
  str: THREE.Mesh;
  halves: THREE.Mesh[];
  arrow: THREE.Group;
}

/** Половины тетивы и стрела для натяжения лука (видны только во время выстрела). Лук — из buildWeapon('bow'). */
export function makeBowDraw(weapon: THREE.Object3D): BowDraw | null {
  const str = weapon.getObjectByName('bowstring') as THREE.Mesh | undefined;
  if (!str || !str.parent) return null;
  const mat = str.material as THREE.Material;
  const halves = [0, 1].map(() => {
    const m = new THREE.Mesh(G.cyl(0.005, 0.005, 1, 4), mat);
    m.userData.noBake = true;
    m.visible = false;
    str.parent!.add(m);
    return m;
  });
  // Стрела: древко, наконечник, оперение; ось — вдоль y
  const arrow = new THREE.Group();
  arrow.add(part(G.cyl(0.009, 0.009, 1, 5), 0xc9a36a, { outline: false }));
  arrow.add(part(G.cone(0.02, 0.07, 4), 0xc6ccd4, { pos: [0, 0.53, 0], outline: false, metal: 0.8, rough: 0.3 }));
  for (const a of [0, Math.PI / 2]) arrow.add(part(G.box(0.002, 0.11, 0.035), 0xe94b3c, { pos: [0, -0.42, 0], rot: [0, a, 0], outline: false }));
  arrow.traverse((o) => (o.userData.noBake = true));
  arrow.visible = false;
  str.parent.add(arrow);
  return { str, halves, arrow };
}

const _bv1 = new THREE.Vector3();
const _bv2 = new THREE.Vector3();
const _bv3 = new THREE.Vector3();
const _bv4 = new THREE.Vector3();
const _bup = new THREE.Vector3(0, 1, 0);

/** Отрезок-цилиндр (высота 1 вдоль y) от точки a до b. */
function stretch(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const d = _bv4.copy(b).sub(a);
  const l = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(1, Math.max(0.001, l), 1);
  m.quaternion.setFromUnitVectors(_bup, d.multiplyScalar(1 / Math.max(1e-6, l)));
}

/** Натянуть тетиву к руке (hand — группа кисти, тянущей тетиву), стрелу — от руки через рукоять лука. */
export function poseBowDraw(bd: BowDraw, drawn: boolean, root: THREE.Object3D, hand: THREE.Object3D) {
  bd.str.visible = !drawn;
  bd.arrow.visible = drawn;
  for (const h of bd.halves) h.visible = drawn;
  if (!drawn) return;
  const lg = bd.str.parent!;
  root.updateMatrixWorld(true);
  // Точка натяжения — рука, переведённая в систему лука
  const p = hand.getWorldPosition(_bv1);
  lg.worldToLocal(p);
  const [tx, H] = bd.str.userData.tips as [number, number];
  const grip = _bv2.set(0.12, 0, 0);
  // Не даём тетиве уйти вбок от плоскости лука
  p.z *= 0.3;
  if (p.x > tx - 0.05) p.x = tx - 0.05;
  bd.halves.forEach((m, i) => stretch(m, _bv3.set(tx, i ? -H : H, 0), p));
  // Стрела лежит на полочке у рукояти и упирается хвостом в тетиву
  const dir = _bv4.copy(grip).sub(p);
  const len = dir.length() + 0.18;
  dir.normalize();
  bd.arrow.position.copy(p).addScaledVector(dir, len / 2 - 0.02);
  bd.arrow.quaternion.setFromUnitVectors(_bup, dir);
  bd.arrow.children[0].scale.y = len;
  bd.arrow.children[1].position.y = len / 2 + 0.03;
  for (const f of bd.arrow.children.slice(2)) f.position.y = -len / 2 + 0.07;
}
