import * as THREE from 'three';
import type { Rarity } from '@game/shared';
import { G, part } from './toon';
import { RANK, type Built } from './equipment';
import { lathe, tube, type Pt } from './forge';
import { bead, rope, tassel } from './attire';
import { crumpled } from './garments';
import { fine } from './details';
import { clothTex, engraveTex, leatherTex, metalTex, woodTex } from './textures';
import { mix, mul } from './bodywork';

/**
 * Оружие алхимика — сосуд в руке: из него выплёскивается эликсир. Ось +y — вверх, горлом к врагу (+z), хват в нуле.
 */
type V3 = [number, number, number];
const N = { outline: false as const };
const TWO = { outline: false as const, side: THREE.DoubleSide };
const PI2 = Math.PI * 2;
export const ALCH_ARMS = ['gourd', 'retort', 'ewer', 'mortar', 'atomizer', 'pestle'];

/** Узкий лист-накладка: основание в нуле, остриё по +y. */
const leafBlade = () => lathe2('alLeaf', 0.06, 0.013);
function lathe2(key: string, h: number, w: number) {
  return tube(key, [[0, 0, 0], [0, h * 0.35, 0.006], [0, h * 0.7, 0.006], [0, h, 0]], w * 0.72, 0.001, 5, 8);
}

export function alchemistWeapon(tpl: string, r: Rarity, w: THREE.Group, _out: Built) {
  const k = RANK[r];
  const liq = [0x5ff0b8, 0x58b8ff, 0xc77dff, 0xffc23a, 0xff5a4a][k];
  const metal = [0xd6a848, 0xd8b048, 0xa9b4dc, 0xf0c860, 0xc05a2c][k];
  const MT = { ...N, metal: 0.86, rough: 0.28 };
  const add = <T extends THREE.Object3D>(o: T, to: THREE.Object3D = w): T => (to.add(o), o);
  const P = (geo: THREE.BufferGeometry, col: number, o: Parameters<typeof part>[2] = {}, to?: THREE.Object3D) => add(part(geo, col, { ...N, ...o }), to);
  const brew = (geo: THREE.BufferGeometry, o: Parameters<typeof part>[2] = {}, g = 0.7, col = liq) => P(geo, mul(col, 0.62), { emissive: col, emissiveIntensity: g * 0.5, rough: 0.1, metal: 0.05, ...o });
  const glass = (geo: THREE.BufferGeometry, op = 0.28, o: Parameters<typeof part>[2] = {}) => { const m = P(geo, 0xe0faf6, { transparent: true, opacity: op, rough: 0.05, metal: 0.25, ...o }); m.renderOrder = 2; return m; };
  const ring = (R: number, t: number, y: number, col = metal, o: Parameters<typeof part>[2] = MT) => P(G.torus(R, t, PI2, 7, 26), col, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], ...o });

  if (tpl === 'gourd') {
    const SK = [0xd89a48, 0x3f8f86, 0x5a3f8e, 0xf2ead6, 0x2c2226][k];
    const WV = [0x3d7468, 0xe8d8a0, 0xbfd0ff, 0xd8a02a, 0xff7a3a][k];
    const DT = [0xb0473a, 0xf2b84a, 0xff8ad8, 0x2f9a78, 0xffc23a][k];
    const PT = k >= 1 ? { metal: 0.7, rough: 0.32 } : { rough: 0.6 };
    const prof: Pt[] = [[0, -0.265], [0.05, -0.262], [0.1, -0.235], [0.128, -0.18], [0.128, -0.125], [0.1, -0.07], [0.06, -0.035], [0.046, 0], [0.05, 0.03], [0.072, 0.065], [0.082, 0.105], [0.072, 0.145], [0.046, 0.175], [0.032, 0.2], [0.03, 0.235], [0.038, 0.25]];
    P(crumpled('alGourd', lathe('alGourd', prof, 30), 0.004, [14, 10, 14]), SK, { rough: 0.42 });
    // Роспись: зелёная волна и точки по нижней чаше, поясок по верхней
    for (const [y, R] of [[-0.215, 0.1185], [-0.095, 0.1185]] as const) P(G.torus(R, 0.0052, PI2, 6, 30), WV, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], ...PT });
    const wave: V3[] = Array.from({ length: 49 }, (_, i) => { const a = (i / 48) * PI2; const y = -0.155 + 0.026 * Math.sin(a * 6); const R = 0.1285; return [Math.sin(a) * R, y, Math.cos(a) * R]; });
    P(tube('alGourdW', wave, 0.006, 0.006, 6, fine() ? 110 : 50), WV, PT);
    for (let i = 0; i < 6; i++) { const a = ((i + 0.75) / 6) * PI2; P(G.sphere(0.0095, 8, 6), DT, { pos: [Math.sin(a) * 0.128, -0.157, Math.cos(a) * 0.128], rough: 0.6 }); }
    ring(0.0825, 0.005, 0.105, DT, PT);
    // Верёвка на перехвате и кисть
    P(rope('alGourdR', Array.from({ length: 21 }, (_, i) => { const a = (i / 20) * PI2 * 2; return [Math.sin(a) * 0.053, -0.014 + i * 0.0016, Math.cos(a) * 0.053] as V3; }), 0.0105, 20), 0xc9a968, { rough: 0.9 });
    const t = tassel(0.075, DT, 0xe2b54a);
    t.position.set(0.075, -0.055, 0.045);
    add(t);
    P(tube('alGourdC', [[0.05, -0.008, 0.02], [0.07, -0.02, 0.04], [0.075, -0.05, 0.045]], 0.005, 0.005, 5, 8), 0xc9a968);
    // Горлышко: латунный носик, эликсир светится
    P(lathe('alGourdN', [[0.032, 0.225], [0.042, 0.232], [0.046, 0.258], [0.04, 0.266], [0.03, 0.262]], 20), metal, { ...TWO, ...MT });
    brew(lathe('alGourdL', [[0.034, 0.252], [0.02, 0.262], [0, 0.266]], 16), {}, 1);
  } else if (tpl === 'retort') {
    // Рукоять-держатель с медным хомутом, колба и длинный клюв вперёд
    P(lathe('alRetH', [[0, -0.15], [0.03, -0.146], [0.041, -0.11], [0.034, -0.05], [0.032, 0.03], [0.036, 0.08]], 16), [0x7a4a28, 0x6a3a24, 0x3e3054, 0xe8dcc4, 0x2a1c20][k], { map: woodTex(), rough: 0.6 });
    ring(0.035, 0.0075, 0.075);
    ring(0.041, 0.0075, -0.11);
    P(tube('alRetArm', [[0, 0.07, 0], [0, 0.115, 0.02], [0, 0.13, 0.055]], 0.015, 0.013, 8, 10), metal, MT);
    const c: V3 = [0, 0.14, 0.165];
    P(G.torus(0.117, 0.0085, PI2, 7, 32), metal, { pos: c, rot: [Math.PI / 2, 0, 0], ...MT });
    P(G.torus(0.117, 0.007, PI2, 7, 32), metal, { pos: c, rot: [0, Math.PI / 2, 0], ...MT });
    brew(lathe('alRetL', [[0, -0.103], [0.055, -0.087], [0.09, -0.045], [0.101, 0.0], [0.098, 0.022], [0, 0.026]], 26), { pos: c }, 0.75);
    glass(G.sphere(0.112, 26, 18), 0.28, { pos: c });
    // Клюв — медный, на конце светится капля
    P(tube('alRetB', [[0, 0.215, 0.16], [0, 0.3, 0.19], [0, 0.335, 0.28], [0, 0.29, 0.4], [0, 0.2, 0.5]], 0.05, 0.017, 12, 36), [0xc06f3c, 0xcf7c44, 0x8fa0d8, 0xf2d27a, 0x5a2a2c][k], { metal: 0.82, rough: 0.3, map: metalTex() });
    P(G.torus(0.052, 0.008, PI2, 6, 22), metal, { pos: [0, 0.235, 0.163], rot: [Math.PI / 2 + 0.25, 0, 0], ...MT });
    P(G.torus(0.021, 0.006, PI2, 6, 16), metal, { pos: [0, 0.207, 0.492], rot: [0.85, 0, 0], ...MT });
    brew(G.sphere(0.019, 12, 9), { pos: [0, 0.184, 0.515], scale: [1, 1.25, 1] }, 1);
    P(lathe('alRetP', [[0, 0.03], [0.02, 0.026], [0.024, 0.01], [0.02, 0]], 14), 0x9a7148, { pos: [0, 0.25, 0.13], rot: [-0.35, 0, 0] });
  } else if (tpl === 'ewer') {
    // Высокий стеклянный кувшин в золотой оправе: ручка в кулаке, носик вперёд
    const z = 0.145;
    P(tube('alEwH', [[0, 0.235, 0.085], [0, 0.25, 0.03], [0, 0.19, -0.012], [0, 0.06, -0.004], [0, -0.06, 0.006], [0, -0.14, 0.05], [0, -0.155, 0.1]], 0.0165, 0.0135, 9, 36), metal, MT);
    brew(lathe('alEwL', [[0, -0.19], [0.05, -0.185], [0.09, -0.14], [0.104, -0.08], [0.1, -0.02], [0.08, 0.04], [0, 0.044]], 28), { pos: [0, 0, z] }, 0.7);
    glass(lathe('alEwG', [[0.04, -0.2], [0.096, -0.15], [0.112, -0.08], [0.107, -0.015], [0.082, 0.055], [0.05, 0.13], [0.044, 0.2], [0.05, 0.25]], 32), 0.3, { pos: [0, 0, z] });
    P(lathe('alEwF', [[0, -0.265], [0.075, -0.262], [0.078, -0.248], [0.04, -0.232], [0.036, -0.215], [0.055, -0.195], [0.07, -0.18]], 26), metal, { pos: [0, 0, z], ...MT, map: engraveTex() });
    for (const [y, R, t] of [[-0.08, 0.1135, 0.0085], [0.055, 0.0835, 0.0075], [0.13, 0.052, 0.007]] as const) P(G.torus(R, t, PI2, 7, 30), metal, { pos: [0, y, z], rot: [Math.PI / 2, 0, 0], ...MT });
    for (let i = 0; i < 4; i++) P(tube('alEwR', [[0.085, 0.05, 0], [0.11, -0.02, 0], [0.115, -0.08, 0], [0.098, -0.15, 0], [0.066, -0.19, 0]], 0.0055, 0.0055, 5, 16), metal, { pos: [0, 0, z], rot: [0, (i / 4) * PI2 + Math.PI / 4, 0], ...MT });
    P(lathe('alEwT', [[0.048, 0.235], [0.058, 0.24], [0.062, 0.268], [0.05, 0.275]], 24), metal, { pos: [0, 0, z], ...TWO, ...MT });
    P(tube('alEwS', [[0, 0.235, z + 0.035], [0, 0.262, z + 0.085], [0, 0.3, z + 0.115]], 0.026, 0.013, 9, 14), metal, MT);
    add(bead(0.017, 0xff5a6a, [0, -0.08, z + 0.118], 0.6));
    P(lathe('alEwC', [[0, 0.325], [0.014, 0.318], [0.018, 0.3], [0.045, 0.285], [0.056, 0.27]], 22), metal, { pos: [0, 0, z], ...MT, map: engraveTex() });
  } else if (tpl === 'mortar') {
    // Каменная ступка на ножке: внутри светится растёртая зелень
    const ST = [0xd9d4c4, 0x9cc8b0, 0x7a68b8, 0xf6efe2, 0x3a3038][k];
    P(lathe('alMoG', [[0, -0.1], [0.055, -0.098], [0.06, -0.085], [0.036, -0.06], [0.031, 0], [0.036, 0.045], [0.06, 0.07]], 22), ST, { rough: 0.55 });
    P(lathe('alMoB', [[0.05, 0.06], [0.1, 0.085], [0.135, 0.14], [0.148, 0.21], [0.158, 0.255], [0.15, 0.266], [0.136, 0.262], [0.128, 0.215], [0.118, 0.2]], 34), ST, { rough: 0.5 });
    for (const [y, R] of [[0.245, 0.156], [0.115, 0.123]] as const) ring(R, 0.0065, y, k ? metal : 0x5f8a4a, k ? MT : { rough: 0.7 });
    brew(lathe('alMoL', [[0.131, 0.215], [0.08, 0.228], [0, 0.236]], 24), {}, 0.9);
    for (const [x, z, R] of [[0.05, 0.03, 0.024], [-0.045, 0.045, 0.018], [0.0, -0.06, 0.021]] as const) brew(G.sphere(R, 9, 7), { pos: [x, 0.232, z] }, 0.7, mix(liq, 0xffffff, 0.35));
    ring(0.04, 0.008, -0.062);
  } else if (tpl === 'pestle') {
    P(lathe('alPe', [[0, -0.13], [0.02, -0.126], [0.027, -0.1], [0.02, -0.04], [0.019, 0.08], [0.026, 0.16], [0.042, 0.2], [0.046, 0.235], [0.034, 0.262], [0, 0.27]], 18), [0xd9d4c4, 0x9cc8b0, 0x7a68b8, 0xf6efe2, 0x3a3038][k], { rough: 0.5 });
    P(G.sphere(0.03, 12, 9), liq, { pos: [0, 0.255, 0], scale: [1.2, 0.5, 1.2], emissive: liq, emissiveIntensity: 0.6 });
  } else {
    // Распылитель: рукоять, стеклянный шар, носик-раструб и резиновая груша на шланге
    P(lathe('alAtH', [[0, -0.14], [0.034, -0.138], [0.042, -0.12], [0.034, -0.07], [0.032, 0.03], [0.04, 0.07]], 18), [0x2f4a52, 0x24505a, 0x3e3068, 0xe8dcc4, 0x3a161a][k], { map: leatherTex(), rough: 0.6 });
    ring(0.042, 0.0075, -0.122);
    P(lathe('alAtC', [[0.036, 0.06], [0.06, 0.07], [0.075, 0.095], [0.06, 0.11]], 24), metal, { ...TWO, ...MT });
    brew(lathe('alAtL', [[0, -0.1], [0.055, -0.085], [0.09, -0.045], [0.101, 0.005], [0.096, 0.03], [0, 0.034]], 26), { pos: [0, 0.2, 0] }, 0.75);
    glass(G.sphere(0.113, 28, 20), 0.28, { pos: [0, 0.2, 0] });
    for (let i = 0; i < 2; i++) P(G.torus(0.117, 0.0062, PI2, 6, 32), metal, { pos: [0, 0.2, 0], rot: [0, (i * Math.PI) / 2 + Math.PI / 4, 0], ...MT });
    P(lathe('alAtT', [[0.045, 0.3], [0.052, 0.305], [0.05, 0.335], [0.03, 0.35], [0.026, 0.375], [0, 0.382]], 20), metal, MT);
    P(tube('alAtN', [[0, 0.335, 0], [0, 0.345, 0.07], [0, 0.342, 0.14]], 0.018, 0.013, 9, 12), metal, MT);
    P(lathe('alAtB', [[0.014, 0], [0.018, 0.02], [0.04, 0.055], [0.044, 0.062], [0.036, 0.06], [0.012, 0.02]], 20), metal, { pos: [0, 0.342, 0.13], rot: [Math.PI / 2, 0, 0], ...TWO, ...MT });
    brew(G.sphere(0.014, 9, 7), { pos: [0, 0.342, 0.165] }, 1);
    P(tube('alAtO', [[0, 0.335, -0.03], [0, 0.34, -0.09], [0.02, 0.28, -0.14], [0.03, 0.18, -0.15]], 0.011, 0.011, 8, 22), 0x7a3a4a, { map: clothTex(), rough: 0.9 });
    P(lathe('alAtP', [[0, -0.06], [0.03, -0.052], [0.046, -0.02], [0.042, 0.015], [0.022, 0.045], [0.012, 0.052]], 20), 0xb04a5c, { pos: [0.032, 0.14, -0.15], rough: 0.5 });
  }
  // Чем дороже вещь, тем богаче оправа: самоцветы — крылатые накладки — языки живого света
  const at = ({ gourd: [0, -0.155, 0, 0.136], retort: [0, 0.14, 0.165, 0.126], ewer: [0, -0.08, 0.145, 0.12], mortar: [0, 0.18, 0, 0.143], atomizer: [0, 0.2, 0, 0.124] } as Record<string, [number, number, number, number]>)[tpl];
  if (!at || k < 1) return;
  const [cx, cy, cz, R] = at;
  const g = new THREE.Group();
  g.position.set(cx, cy, cz);
  add(g);
  const face = (o: THREE.Object3D, a: number, y = 0, r = R) => { o.position.set(Math.sin(a) * r, y, Math.cos(a) * r); o.rotation.y = a; g.add(o); return o; };
  const sides = tpl === 'ewer' ? [0.9, -0.9] : [Math.PI / 2, -Math.PI / 2];
  for (const a of sides) {
    const m = new THREE.Group();
    m.add(part(lathe('alCab', [[0, 0.016], [0.02, 0.013], [0.03, 0.004], [0.033, -0.006]], 18), metal, { rot: [Math.PI / 2, 0, 0], ...MT }));
    const jw = mix(liq, 0xffffff, 0.15);
    m.add(part(G.sphere(0.0165, 12, 9), mul(jw, 0.75), { pos: [0, 0, 0.012], scale: [1, 1, 0.6], emissive: jw, emissiveIntensity: 0.18 + k * 0.1, rough: 0.12, ...N }));
    if (k >= 2) for (const s of [-1, 1]) for (let i = 0; i < (k >= 3 ? 3 : 2); i++) {
      const f = part(leafBlade(), k >= 4 ? 0xff7a3a : metal, { ...MT, side: THREE.DoubleSide });
      f.position.set(s * 0.022, 0.006 - i * 0.008, 0.002 - i * 0.004);
      f.rotation.set(-0.25, s * 0.45, -s * (0.55 + i * 0.42));
      f.scale.setScalar(1.15 - i * 0.2);
      m.add(f);
    }
    face(m, a);
  }
  if (k >= 3) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI2 + PI2 / 16;
    if (Math.abs(Math.cos(a)) < 0.3) continue;
    const c = k >= 4 ? 0xffb050 : 0xfff0b0;
    face(part(G.sphere(0.0075, 7, 5), c, { emissive: c, emissiveIntensity: 0.55, ...N }), a, 0, R + 0.002);
  }
  if (k >= 4) for (const a of sides) {
    // Языки жара вдоль бока: эликсир прожигает оправу
    const c = new THREE.Group();
    for (const [x, h, t] of [[-0.03, 0.06, 0.35], [0, 0.085, 0], [0.03, 0.06, -0.35]] as const) {
      const q = part(leafBlade(), 0xffa040, { emissive: 0xff5a20, emissiveIntensity: 0.9, side: THREE.DoubleSide, ...N });
      q.position.set(x, 0.028, 0);
      q.rotation.z = t * 0.6;
      q.scale.set(1, h / 0.06, 1);
      c.add(q);
    }
    face(c, a, 0.01, R - 0.002);
  }
}
