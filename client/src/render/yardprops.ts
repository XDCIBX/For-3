import * as THREE from 'three';
import { shadeHex, wbox } from './architecture';
import { rackSpear } from './camps';
import { DETAIL } from './detail';
import { fine } from './details';
import { block, cached, forged, lathe, plate, runeLine, tube, type Pt } from './forge';
import { boulderGeo } from './rocks';
import { ashlarTex, boardTex, clothTex, leatherTex, metalTex, rockTex, woodTex } from './textures';
import { G, part, toon } from './toon';

/** Утварь дворов поселения: оружейная стойка, доспех на манекене, горн, наковальня, точило, сундуки, вывеска банка, кристалл алтаря. */

const OAK = 0x6a4628, DARK = 0x4a3220, STEEL = 0xb4bec8, DARK_STEEL = 0x4c5058, GOLD = 0xe8b440;

/** Меч остриём вниз (как в стойке): начало координат — остриё, рукоять сверху. */
export function rackSword(seed = 0): THREE.Group {
  const g = new THREE.Group();
  const L = 0.86, fit = [0xc89a3c, 0x7c828c, 0x9a6a3a][seed % 3];
  const w = (u: number) => (u > 0.86 ? 0.036 * Math.sqrt(Math.max(0, (1 - u) / 0.14)) : 0.044 - 0.008 * u);
  g.add(part(forged('ysword', { c: (u) => [0, L * (1 - u)], wl: w, wr: w, th: 0.018, fuller: [0.02, 0.62, 0.3], segs: 14 }), 0xc8d0d8, { metal: 0.9, rough: 0.26, vertexColors: true, outline: false }));
  g.add(part(tube(`yguard${seed % 2}`, [[-0.13, seed % 2 ? -0.03 : 0.02, 0], [-0.06, 0, 0], [0.06, 0, 0], [0.13, seed % 2 ? -0.03 : 0.02, 0]], 0.017, 0.017, 8, 10), fit, { pos: [0, L + 0.01, 0], metal: 0.85, rough: 0.35, outline: false }));
  g.add(part(G.cyl(0.016, 0.019, 0.17, 8), [0x5a2a20, 0x2a3040, 0x4a3422][seed % 3], { pos: [0, L + 0.1, 0], map: leatherTex(), outline: false }));
  g.add(part(G.sphere(0.03, 10, 8), fit, { pos: [0, L + 0.205, 0], scale: [1, 1, 0.75], metal: 0.85, rough: 0.35, outline: false }));
  return g;
}

/** Стойка с оружием: рама на лапах, жерди с пазами, копья, мечи и секира. */
export function weaponRack(): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  for (const s of [-1, 1]) {
    g.add(part(G.box(0.1, 1.22, 0.1), OAK, { pos: [s * 0.8, 0.61, 0], map: wood, outline: false }));
    g.add(part(block(0.1, 0.09, 0.6, 0.015), DARK, { pos: [s * 0.8, 0.045, 0], map: wood, outline: false }));
    g.add(part(G.box(0.05, 0.34, 0.06), OAK, { pos: [s * 0.8, 0.2, 0.13], rot: [-0.7, 0, 0], map: wood, outline: false }));
    g.add(part(lathe('rackKnob', [[0.03, 0], [0.055, 0.03], [0.045, 0.07], [0, 0.09]], 10), GOLD, { pos: [s * 0.8, 1.22, 0], metal: 0.8, rough: 0.35, outline: false }));
  }
  for (const [y, z] of [[0.24, 0.02], [1.04, 0.0]]) g.add(part(G.box(0.1, 1.62, 0.12), y > 1 ? OAK : DARK, { pos: [0, y, z], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  // Рогульки, на которых висит оружие
  if (fine()) for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.add(part(G.cyl(0.012, 0.012, 0.1, 5), DARK, { pos: [-0.6 + i * 0.24 + s * 0.035, 1.06, 0.09], rot: [Math.PI / 2, 0, 0], outline: false }));
  for (let i = 0; i < 6; i++) {
    const x = -0.6 + i * 0.24;
    if (i === 0 || i === 5) {
      const sp = rackSpear(i);
      sp.position.set(x, 0.04, 0.16);
      sp.rotation.x = -0.07;
      g.add(sp);
    } else if (i === 3) {
      g.add(part(G.cyl(0.02, 0.023, 1.3, 8), 0x7a5230, { pos: [x, 0.69, 0.13], rot: [-0.05, 0, 0], map: wood, outline: false }));
      g.add(part(plate('rackAxe', [[-0.03, 0.05], [0.07, 0.07], [0.19, 0.17], [0.225, 0.03], [0.19, -0.13], [0.07, -0.03], [-0.03, -0.05], [-0.08, 0]], 0.026, 0.011), STEEL, { pos: [x, 1.24, 0.1], metal: 0.85, rough: 0.3, outline: false }));
    } else {
      const sw = rackSword(i);
      sw.position.set(x, 0.27, 0.13);
      sw.rotation.x = -0.04;
      g.add(sw);
    }
  }
  return g;
}

/** Щит на стене (лицом к +z): доски или роспись клиньями, обод с заклёпками, умбон. */
export function wallShield(seed: number, r = 0.25): THREE.Group {
  const g = new THREE.Group();
  const c = [0xa83a2a, 0x2a5aa8, 0x3a7a48][seed % 3], b = 0xe8dcc0;
  g.add(part(lathe(`wsh${r}`, [[r, 0], [r * 0.97, 0.03], [r * 0.6, 0.055], [0, 0.065]], 22), shadeHex(c, 0.9), { rot: [Math.PI / 2, 0, 0], map: boardTex(), outline: false }));
  // Светлые клинья — роспись, лежит по выпуклости
  const wedge = cached(`wshw${r}`, () => {
    const pos: number[] = [], idx: number[] = [], n = 5, m = 6;
    for (let q = 0; q < 4; q++) for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
      const a = (q / 4) * Math.PI * 2 + (i / n) * (Math.PI / 4), k = j / m, R = r * 0.95 * k;
      pos.push(Math.cos(a) * R, Math.sin(a) * R, (k < 0.6 ? 0.065 - 0.01 * (k / 0.6) : 0.055 - 0.025 * ((k - 0.6) / 0.37)) + 0.003);
      if (i < n && j < m) { const o = q * (n + 1) * (m + 1) + i * (m + 1) + j; idx.push(o, o + 1, o + m + 1, o + 1, o + m + 2, o + m + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  });
  g.add(part(wedge, b, { outline: false }));
  g.add(part(G.torus(r, 0.02, Math.PI * 2, 6, 26), DARK_STEEL, { pos: [0, 0, 0.025], metal: 0.75, rough: 0.4, outline: false }));
  g.add(part(lathe('wboss', [[0.085, 0], [0.08, 0.014], [0.05, 0.02], [0.045, 0.05], [0.02, 0.068], [0, 0.07]], 16), GOLD, { pos: [0, 0, 0.055], rot: [Math.PI / 2, 0, 0], metal: 0.85, rough: 0.3, outline: false }));
  if (fine()) for (let i = 0; i < 8; i++) g.add(part(G.sphere(0.011, 6, 5), GOLD, { pos: [Math.cos((i / 8) * 6.283) * r, Math.sin((i / 8) * 6.283) * r, 0.045], metal: 0.8, outline: false }));
  return g;
}

/**
 * Доспех на стойке. steel — латный: кираса с ребром, юбка-ламы, наплечники, руки, шлем с забралом и плюмажем;
 * иначе — стёганка и кожаный колпак. col — цвет плюмажа и пояса.
 */
export function armourStand(steel: boolean, col = 0xa83a2a): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex(), n = 24;
  g.add(part(G.cyl(0.04, 0.05, 1.86, 8), OAK, { pos: [0, 0.95, 0], map: wood, outline: false }));
  for (const r of [0.4, -0.4 + Math.PI / 2 + 0.4]) g.add(part(block(0.62, 0.07, 0.1, 0.015), DARK, { pos: [0, 0.035, 0], rot: [0, r, 0], map: wood, outline: false }));
  g.add(part(G.cyl(0.03, 0.03, 0.66, 7), OAK, { pos: [0, 1.56, 0], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  const m: NonNullable<Parameters<typeof part>[2]> = steel ? { metal: 0.82, rough: 0.33, map: metalTex(), outline: false } : { map: clothTex(), outline: false };
  const main = steel ? STEEL : 0xa88a5c, dark = steel ? 0x8a949e : 0x7a5a38;
  // Кираса: овальное сечение, грудь вперёд, талия, вырез под шею
  const torso = cached(`cuirass${steel}|${DETAIL.level}`, () => {
    const prof: Pt[] = [[0.2, 0], [0.185, 0.06], [0.2, 0.16], [0.235, 0.3], [0.245, 0.4], [0.225, 0.48], [0.16, 0.54], [0.105, 0.56]];
    const geo = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), fine() ? 32 : 14);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), front = Math.max(0, z) / 0.24;
      const chest = Math.exp(-(((y - 0.33) / 0.15) ** 2));
      const rib = steel ? 0.03 * Math.max(0, 1 - Math.abs(x) / 0.07) * front : 0;
      const quilt = steel ? 0 : 0.008 * Math.abs(Math.sin(Math.atan2(z, x) * 11));
      p.setXYZ(i, x * (1 + quilt * 3), y - (y > 0.5 ? front * 0.03 : 0), z * (0.74 + 0.16 * chest * front + quilt * 3) + rib * (0.4 + chest));
    }
    geo.computeVertexNormals();
    return geo;
  });
  g.add(part(torso, main, { ...m, pos: [0, 1.08, 0] }));
  if (steel) {
    g.add(part(G.torus(0.108, 0.016, Math.PI * 2, 6, 22), GOLD, { pos: [0, 1.635, 0.0], rot: [Math.PI / 2 - 0.12, 0, 0], scale: [1, 0.82, 1], metal: 0.85, outline: false }));
    // Набедренные ламы внахлёст
    for (let i = 0; i < 3; i++) g.add(part(lathe(`tasset${i}`, [[0.2 + i * 0.018, 0.075], [0.225 + i * 0.02, 0.02], [0.23 + i * 0.02, 0]], n), i % 2 ? dark : main, { ...m, pos: [0, 1.03 - i * 0.062, 0], scale: [1, 1, 0.8] }));
  } else {
    g.add(part(lathe('gambSkirt', [[0.19, 0.26], [0.235, 0.12], [0.27, 0]], n), main, { ...m, pos: [0, 0.84, 0], scale: [1, 1, 0.82] }));
    for (let i = 0; i < 4; i++) g.add(part(G.cyl(0.014, 0.014, 0.05, 6), 0x4a3020, { pos: [0, 1.2 + i * 0.1, 0.2 + (i === 2 ? 0.015 : i === 1 ? 0.01 : 0)], rot: [0, 0, Math.PI / 2], outline: false }));
  }
  g.add(part(lathe('standBelt', [[0.194, 0], [0.202, 0.02], [0.194, 0.05]], n), 0x4a2a1a, { pos: [0, 1.1, 0], scale: [1, 1, 0.82], map: leatherTex(), outline: false }));
  g.add(part(G.torus(0.028, 0.009, Math.PI * 2, 5, 10), GOLD, { pos: [0, 1.125, 0.172], metal: 0.85, outline: false }));
  // Наплечники в три ламы и пустые наручи, свисающие с перекладины
  for (const s of [-1, 1]) {
    for (let i = 0; i < (steel ? 3 : 1); i++) {
      g.add(part(lathe(`pauld${i}`, [[0.125 - i * 0.008, 0], [0.12 - i * 0.008, 0.05], [0.085, 0.105], [0.035, 0.13], [0, 0.135]], 18), i % 2 ? dark : main, { ...m, pos: [s * (0.29 + i * 0.022), 1.5 - i * 0.055, 0], rot: [0, 0, -s * (0.55 + i * 0.12)], scale: [1, 1, 0.95] }));
    }
    if (steel) g.add(part(G.torus(0.12, 0.012, Math.PI * 2, 5, 18), GOLD, { pos: [s * 0.336, 1.388, 0], rot: [Math.PI / 2, -s * 0.79, 0], scale: [0.92, 0.88, 1], metal: 0.85, outline: false }));
    g.add(part(lathe('standArm', [[0.05, 0], [0.062, 0.08], [0.052, 0.24], [0.068, 0.3], [0.066, 0.36], [0.056, 0.46], [0.062, 0.52]], 14), steel ? dark : main, { ...m, pos: [s * 0.37, 0.93, 0.01], rot: [0, 0, s * 0.07] }));
    if (steel) g.add(part(lathe('standElbow', [[0, -0.075], [0.06, -0.04], [0.082, 0], [0.06, 0.04], [0, 0.075]], 12), main, { ...m, pos: [s * 0.352, 1.24, 0.015] }));
  }
  // Голова: болванка и шлем (чуть утоплена в ворот)
  const head = new THREE.Group();
  head.position.y = -0.055;
  g.add(head);
  if (steel) {
    head.add(part(lathe('standHelm', [[0.125, 0], [0.13, 0.03], [0.142, 0.12], [0.138, 0.2], [0.1, 0.28], [0.045, 0.32], [0, 0.33]], n), main, { ...m, pos: [0, 1.72, 0], scale: [0.95, 1, 1.08] }));
    head.add(part(plate('standComb', [[-0.15, 0.13], [-0.13, 0.24], [-0.05, 0.325], [0.04, 0.34], [0.12, 0.28], [0.15, 0.17], [0.11, 0.24], [0.03, 0.3], [-0.05, 0.29], [-0.12, 0.2]], 0.02, 0.006), GOLD, { pos: [0, 1.725, 0], rot: [0, -Math.PI / 2, 0], metal: 0.85, rough: 0.3, outline: false }));
    // Забрало: клин с прорезью и дырочками
    head.add(part(cached(`standVisor|${DETAIL.level}`, () => {
      const nu = 14, nv = 6, pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const a = (i / nu - 0.5) * 2.5, v = j / nv, beak = Math.max(0, 1 - Math.abs(a) / 0.9) * Math.sin(Math.min(1, v * 1.15 + 0.1) * Math.PI) * 0.055;
        const R = 0.147 + beak - 0.012 * v;
        pos.push(Math.sin(a) * R * 0.96, 0.015 + v * 0.14, Math.cos(a) * R * 1.09);
        uv.push(i / nu, v);
        if (i < nu && j < nv) { const o = j * (nu + 1) + i; idx.push(o, o + 1, o + nu + 1, o + 1, o + nu + 2, o + nu + 1); }
      }
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      q.setIndex(idx);
      q.computeVertexNormals();
      return q;
    }), dark, { ...m, pos: [0, 1.72, 0] }));
    head.add(part(cached('standSlit', () => new THREE.TorusGeometry(0.148, 0.012, 4, 16, 1.9).rotateZ(Math.PI / 2 - 0.95).rotateX(Math.PI / 2)), 0x101216, { pos: [0, 1.888, 0.0], scale: [0.98, 0.9, 1.1], outline: false }));
    if (fine()) {
      for (let i = 0; i < 8; i++) head.add(part(G.sphere(0.006, 5, 4), 0x101216, { pos: [(i < 4 ? -1 : 1) * (0.035 + (i % 2) * 0.022), 1.775 + Math.floor((i % 4) / 2) * 0.028, 0.176 - (i % 2) * 0.012], outline: false }));
      for (const s of [-1, 1]) head.add(part(G.cyl(0.02, 0.02, 0.014, 10), GOLD, { pos: [s * 0.139, 1.86, 0.02], rot: [0, 0, Math.PI / 2], metal: 0.85, outline: false }));
      // Плюмаж: перья дугой назад
      for (let i = 0; i < 5; i++) head.add(part(tube(`plumeF${i}`, [[0, 0, 0], [(i - 2) * 0.012, 0.12, -0.05], [(i - 2) * 0.026, 0.15, -0.16], [(i - 2) * 0.034, 0.05 - Math.abs(i - 2) * 0.02, -0.27]], 0.022, 0.012, 7, 12, 0.55), shadeHex(col, 0.85 + (i % 2) * 0.25), { pos: [0, 2.03, -0.03], outline: false }));
    }
  } else {
    head.add(part(G.sphere(0.12, 14, 12), 0xd8b888, { pos: [0, 1.82, 0], scale: [0.95, 1.2, 1], map: clothTex(), outline: false }));
    head.add(part(lathe('standCap', [[0.138, 0], [0.142, 0.04], [0.125, 0.12], [0.07, 0.18], [0, 0.2]], n), 0x6a4024, { pos: [0, 1.82, 0], map: leatherTex(), outline: false }));
    if (fine()) for (const r of [0, Math.PI / 2]) head.add(part(G.torus(0.143, 0.008, Math.PI, 4, 14), 0x4a2a18, { pos: [0, 1.845, 0], rot: [0, r, 0], scale: [1, 1.22, 1], outline: false }));
  }
  return g;
}

/** Кузнечный горн лицом к +z: кладка с устьем-аркой, угли внутри, вытяжной колпак; рядом меха на раме. */
export function forgeHearth(): THREE.Group {
  const g = new THREE.Group();
  const ash = ashlarTex(), rock = rockTex();
  g.add(part(wbox(1.05, 0.34, 0.84, 1.1), 0x7e746c, { pos: [0, 0.17, 0], map: ash, outline: false }));
  for (const s of [-1, 1]) g.add(part(wbox(0.24, 0.62, 0.84, 1.1), 0x7e746c, { pos: [s * 0.405, 0.65, 0], map: ash, outline: false }));
  g.add(part(wbox(0.6, 0.62, 0.2, 1.1), 0x3a3230, { pos: [0, 0.65, -0.32], map: ash, outline: false }));
  // Замковые камни арки устья
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.07 + (i / 6) * 0.86);
    g.add(part(block(0.13, 0.15, 0.14, 0.018), i === 3 ? 0xa89c90 : 0x8c8278, { pos: [Math.cos(a) * 0.32, 0.6 + Math.sin(a) * 0.27, 0.4], rot: [0, 0, a - Math.PI / 2], map: rock, outline: false }));
  }
  g.add(part(wbox(1.05, 0.12, 0.84, 1.1), 0x7e746c, { pos: [0, 0.99, 0], map: ash, outline: false }));
  g.add(part(wbox(1.16, 0.09, 0.95, 1.1), 0x968c82, { pos: [0, 1.07, 0], map: rock, outline: false }));
  // Колпак сужается к трубе
  g.add(part(cached('hearthHood', () => new THREE.CylinderGeometry(0.2, 0.62, 0.62, 4, 1).rotateY(Math.PI / 4)), 0x6e6660, { pos: [0, 1.42, -0.05], map: ash, outline: false }));
  g.add(part(wbox(0.3, 0.6, 0.3, 1.1), 0x746a62, { pos: [0, 1.96, -0.05], map: ash, outline: false }));
  // Угли: раскалённая россыпь
  const hot = toon(0x3a1408, { emissive: 0xff5a14, emissiveIntensity: 1.7 });
  const bed = new THREE.Mesh(G.box(0.54, 0.05, 0.62), hot);
  bed.position.set(0, 0.36, 0.02);
  g.add(bed);
  for (let i = 0; i < (fine() ? 14 : 5); i++) {
    const x = Math.sin(i * 2.4) * 0.22, z = 0.05 + Math.cos(i * 1.7) * 0.26, r = 0.05 + (i % 3) * 0.014;
    g.add(part(G.ico(r), [0xff7a24, 0x3a2620, 0xc8421a][i % 3], { pos: [x, 0.39, z], rot: [i, i * 2, 0], outline: false }));
  }
  return g;
}

/** Меха: клинья-доски, кожаная гармошка, сопло, рычаг. Сопло смотрит в +z. */
export function bellows(): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  const pear: Pt[] = [[-0.05, 0.42], [0.05, 0.42], [0.12, 0.26], [0.23, 0.02], [0.22, -0.2], [0.12, -0.32], [-0.12, -0.32], [-0.22, -0.2], [-0.23, 0.02], [-0.12, 0.26]];
  const folds = fine() ? 6 : 2;
  for (let i = 0; i <= folds; i++) {
    const t = i / folds, k = i === 0 || i === folds ? 1 : i % 2 ? 0.94 : 0.84;
    g.add(part(plate(`bell${i === 0 || i === folds ? 'b' : 'l'}`, pear, i === 0 || i === folds ? 0.035 : 0.05, 0.012), i === 0 || i === folds ? OAK : i % 2 ? 0x8a4a2a : 0x5e3220, { pos: [0, 0.56 + t * 0.24, 0.02], rot: [Math.PI / 2 - t * 0.3, 0, 0], scale: [k, k, 1], map: i === 0 || i === folds ? wood : leatherTex(), outline: false }));
  }
  g.add(part(lathe('bellNoz', [[0.05, 0], [0.034, 0.12], [0.024, 0.34]], 10), DARK_STEEL, { pos: [0, 0.57, 0.4], rot: [Math.PI / 2, 0, 0], metal: 0.75, outline: false }));
  for (const s of [-1, 1]) for (const z of [-0.22, 0.24]) g.add(part(G.box(0.06, 0.56, 0.06), DARK, { pos: [s * 0.2, 0.28, z], map: wood, outline: false }));
  g.add(part(G.cyl(0.022, 0.026, 0.62, 7), OAK, { pos: [0, 0.98, -0.5], rot: [1.25, 0, 0], map: wood, outline: false }));
  return g;
}

/** Наковальня на колоде: рог, пятка, талия; на лице — заготовка и молот. */
export function anvilProp(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('anvLog', [[0.36, 0], [0.33, 0.1], [0.31, 0.44], [0.3, 0.5], [0, 0.5]], 14), 0x7a5230, { map: woodTex(), outline: false }));
  for (const y of [0.1, 0.4]) g.add(part(G.torus(0.325, 0.016, Math.PI * 2, 4, 20), DARK_STEEL, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], metal: 0.7, outline: false }));
  // Профиль сбоку: рог слева направо, вытянут по толщине
  const steel = { metal: 0.8, rough: 0.38, map: metalTex(), outline: false } as const;
  g.add(part(plate('anvil', [[-0.3, 0.29], [-0.3, 0.21], [-0.18, 0.19], [-0.1, 0.13], [-0.1, 0.08], [-0.19, 0.03], [-0.19, 0], [0.19, 0], [0.19, 0.03], [0.1, 0.08], [0.1, 0.13], [0.2, 0.19], [0.2, 0.29]], 0.2, 0.014), 0x585e68, { ...steel, pos: [0, 0.5, 0] }));
  g.add(part(lathe('anvHorn', [[0.078, 0], [0.072, 0.08], [0.05, 0.2], [0.02, 0.3], [0, 0.33]], 14), 0x626872, { ...steel, pos: [0.19, 0.725, 0], rot: [0, 0, -Math.PI / 2 + 0.06], scale: [0.86, 1, 1.15] }));
  g.add(part(block(0.5, 0.025, 0.19, 0.005), 0x9aa2ac, { pos: [-0.05, 0.795, 0], metal: 0.85, rough: 0.25, outline: false }));
  // Раскалённая заготовка и молот
  g.add(part(block(0.34, 0.022, 0.05, 0.005), 0xff8a30, { pos: [0.02, 0.82, 0.03], rot: [0, 0.5, 0], outline: false }));
  g.add(part(G.cyl(0.013, 0.016, 0.34, 7), 0x8a6238, { pos: [-0.14, 0.835, -0.03], rot: [Math.PI / 2, 0, 0.7], map: woodTex(), outline: false }));
  g.add(part(block(0.13, 0.065, 0.065, 0.012), DARK_STEEL, { pos: [-0.045, 0.845, -0.125], rot: [0, 0.75, 0], metal: 0.8, rough: 0.35, outline: false }));
  return g;
}

/** Точило: камень в раме, ручка, корытце с водой. */
export function grindstone(): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) g.add(part(G.box(0.055, 0.72, 0.055), OAK, { pos: [s * 0.15, 0.34, k * 0.13], rot: [k * -0.36, 0, 0], map: wood, outline: false }));
    g.add(part(G.box(0.05, 0.05, 0.56), DARK, { pos: [s * 0.15, 0.2, 0], map: wood, outline: false }));
  }
  g.add(part(lathe('whet', [[0, -0.055], [0.25, -0.055], [0.268, -0.035], [0.268, 0.035], [0.25, 0.055], [0, 0.055]], 24), 0xb8ae9c, { pos: [0, 0.64, 0], rot: [0, 0, Math.PI / 2], map: rockTex(), outline: false }));
  g.add(part(G.cyl(0.016, 0.016, 0.52, 7), DARK_STEEL, { pos: [0.05, 0.64, 0], rot: [0, 0, Math.PI / 2], metal: 0.75, outline: false }));
  g.add(part(G.box(0.02, 0.17, 0.03), DARK_STEEL, { pos: [0.3, 0.57, 0], metal: 0.75, outline: false }));
  g.add(part(G.cyl(0.018, 0.018, 0.13, 7), 0x8a6238, { pos: [0.36, 0.5, 0], rot: [0, 0, Math.PI / 2], outline: false }));
  g.add(part(G.box(0.2, 0.09, 0.4), DARK, { pos: [0, 0.36, 0], map: wood, outline: false }));
  g.add(part(G.box(0.16, 0.01, 0.36), 0x4a7a92, { pos: [0, 0.408, 0], rough: 0.15, metal: 0.3, outline: false }));
  return g;
}

/** Кадка с водой для закалки. */
export function quenchTub(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('tub', [[0.27, 0], [0.32, 0.46], [0.335, 0.5], [0.295, 0.5], [0.285, 0.4]], 20), 0x8a6038, { map: boardTex(), outline: false }));
  for (const [y, r] of [[0.1, 0.29], [0.38, 0.322]]) g.add(part(G.torus(r, 0.014, Math.PI * 2, 4, 22), DARK_STEEL, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], metal: 0.7, outline: false }));
  g.add(part(G.cyl(0.287, 0.287, 0.01, 20), 0x3a6a88, { pos: [0, 0.42, 0], rough: 0.12, metal: 0.35, outline: false }));
  const s = rackSword(1);
  s.position.set(0.1, 0.12, 0.08);
  s.rotation.set(0.16, 0.7, -0.2);
  g.add(s);
  return g;
}

/** Монета (диск с ободком), лежит в плоскости xz. */
const coinGeo = () => lathe('ycoin', [[0, 0], [0.05, 0], [0.052, 0.008], [0.05, 0.016], [0.042, 0.016], [0.04, 0.012], [0, 0.012]], 12);

/** Окованный сундук; open — крышка откинута, внутри золото и самоцветы. */
export function strongChest(open: boolean, seed = 0): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex(), W = 0.64, H = 0.34, D = 0.42;
  const tone = [0x7c4c28, 0x6a3c24, 0x86582e][seed % 3];
  const iron = { metal: 0.75, rough: 0.42, outline: false } as const;
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) g.add(part(G.box(0.105, W - 0.05, 0.03), shadeHex(tone, 0.92 + (i % 2) * 0.12), { pos: [0, 0.06 + i * 0.112, s * (D / 2 - 0.015)], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  for (const s of [-1, 1]) g.add(part(G.box(0.03, H, D - 0.02), shadeHex(tone, 0.9), { pos: [s * (W / 2 - 0.015), H / 2, 0], map: wood, outline: false }));
  g.add(part(G.box(W - 0.04, 0.03, D - 0.04), 0x3a2416, { pos: [0, 0.03, 0], outline: false }));
  for (const x of [-0.29, 0.29]) for (const z of [-1, 1]) g.add(part(G.box(0.07, H + 0.01, 0.022), DARK_STEEL, { ...iron, pos: [x, H / 2, z * (D / 2 + 0.004)] }));
  for (const x of [-0.12, 0.12]) g.add(part(G.box(0.045, H, 0.018), DARK_STEEL, { ...iron, pos: [x, H / 2, D / 2 + 0.003] }));
  g.add(part(G.box(W + 0.02, 0.035, D + 0.02), DARK_STEEL, { ...iron, pos: [0, 0.018, 0] }));
  // Крышка — полукруглая, на петлях сзади
  const lid = new THREE.Group();
  const half = (key: string, w: number, r: number, hole: number) => plate(`lid|${key}`, [...Array.from({ length: 13 }, (_, i): Pt => [Math.cos((i / 12) * Math.PI) * r, Math.sin((i / 12) * Math.PI) * r * 0.8]), ...(hole ? Array.from({ length: 13 }, (_, i): Pt => [-Math.cos((i / 12) * Math.PI) * hole, Math.sin((i / 12) * Math.PI) * hole * 0.8]) : [])], w, 0.004);
  lid.add(part(half('wood', W - 0.04, D / 2, D / 2 - 0.03), tone, { pos: [0, 0, D / 2], rot: [0, Math.PI / 2, 0], map: wood, outline: false }));
  for (const s of [-1, 1]) lid.add(part(half('cap', 0.025, D / 2 - 0.005, 0), shadeHex(tone, 0.85), { pos: [s * (W / 2 - 0.02), 0, D / 2], rot: [0, Math.PI / 2, 0], map: wood, outline: false }));
  for (const x of [-0.29, -0.1, 0.1, 0.29]) lid.add(part(half('band', 0.05, D / 2 + 0.01, D / 2 - 0.035), DARK_STEEL, { ...iron, pos: [x, 0, D / 2], rot: [0, Math.PI / 2, 0] }));
  lid.position.set(0, H, -D / 2);
  lid.rotation.x = open ? -1.75 : 0;
  g.add(lid);
  // Замок
  g.add(part(plate('lockP', [[-0.05, 0.06], [0.05, 0.06], [0.055, -0.02], [0, -0.075], [-0.055, -0.02]], 0.02, 0.006), GOLD, { pos: [0, H - 0.04, D / 2 + 0.012], metal: 0.85, rough: 0.3, outline: false }));
  g.add(part(G.cyl(0.011, 0.011, 0.012, 8), 0x1a1410, { pos: [0, H - 0.035, D / 2 + 0.024], rot: [Math.PI / 2, 0, 0], outline: false }));
  if (open) {
    g.add(part(G.sphere(0.2, 16, 10), 0xd89c28, { pos: [0, H - 0.09, 0], scale: [1.38, 0.55, 0.88], metal: 0.8, rough: 0.35, outline: false }));
    const n = fine() ? 34 : 8;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, r = Math.sqrt((i + 0.5) / n), x = Math.cos(a) * r * 0.25, z = Math.sin(a) * r * 0.15;
      g.add(part(coinGeo(), i % 4 ? 0xf0bc40 : 0xffd870, { pos: [x, H + 0.015 - r * r * 0.07, z], rot: [Math.sin(i * 3.1) * 0.55, i, Math.cos(i * 1.7) * 0.5], metal: 0.88, rough: 0.28, outline: false }));
    }
    if (fine()) for (const [x, z, c] of [[-0.12, 0.05, 0xe03050], [0.1, -0.04, 0x30b070], [0.02, 0.09, 0x4a80f0]] as const) g.add(part(G.ico(0.034), c, { pos: [x, H + 0.045, z], rot: [0.4, x * 9, 0.3], rough: 0.12, metal: 0.2, outline: false }));
  }
  return g;
}

/** Стопки и россыпь монет на земле; n — сколько стопок. */
export function coinPiles(n: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const x = (i % 3) * 0.13 - 0.13, z = Math.floor(i / 3) * 0.12 + (i % 2) * 0.03, h = 2 + ((i * 5) % 6);
    for (let k = 0; k < h; k++) g.add(part(coinGeo(), k % 2 ? 0xf0bc40 : 0xffd060, { pos: [x + Math.sin(i + k * 2.1) * 0.006, k * 0.016, z + Math.cos(i * 2 + k) * 0.006], rot: [0, k, 0], metal: 0.88, rough: 0.28, outline: false }));
  }
  if (fine()) for (let i = 0; i < n; i++) g.add(part(coinGeo(), 0xf0bc40, { pos: [Math.sin(i * 2.3) * 0.32, 0.004, 0.2 + Math.cos(i * 1.9) * 0.2], rot: [i % 3 ? 0 : 0.25, i, 0], metal: 0.88, rough: 0.28, outline: false }));
  return g;
}

/** Вывеска банка: большая монета с короной, рубчатый гурт. Лицо — в обе стороны по z. */
export function coinSign(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe('bigCoin', [[0, -0.03], [0.29, -0.03], [0.3, -0.045], [0.345, -0.045], [0.36, -0.03], [0.36, 0.03], [0.345, 0.045], [0.3, 0.045], [0.29, 0.03], [0, 0.03]], 40), GOLD, { rot: [Math.PI / 2, 0, 0], metal: 0.9, rough: 0.28, outline: false }));
  const crown: Pt[] = [[-0.15, -0.1], [0.15, -0.1], [0.19, 0.1], [0.085, 0.01], [0, 0.15], [-0.085, 0.01], [-0.19, 0.1]];
  for (const s of [-1, 1]) {
    g.add(part(plate('coinCrown', crown, 0.03, 0.01), 0xffdc80, { pos: [0, -0.01, s * 0.04], metal: 0.9, rough: 0.22, outline: false }));
    if (fine()) {
      for (const [x, y] of [[-0.19, 0.11], [0, 0.16], [0.19, 0.11]]) g.add(part(G.sphere(0.022, 8, 6), 0xffe8a0, { pos: [x, y - 0.005, s * 0.045], metal: 0.85, outline: false }));
      for (let i = 0; i < 28; i++) g.add(part(G.sphere(0.012, 5, 4), 0xffdc80, { pos: [Math.cos((i / 28) * 6.283) * 0.265, Math.sin((i / 28) * 6.283) * 0.265, s * 0.032], metal: 0.85, outline: false }));
    }
  }
  return g;
}

/** Огранённый кристалл: шестигранная призма с двумя остриями, грани плоские, цвет переливается от тёмного низа к светлому верху. */
export function crystalGeo(seed = 0): THREE.BufferGeometry {
  return cached(`ycrystal|${seed}`, () => {
    const n = 6, pos: number[] = [], col: number[] = [], uv: number[] = [];
    const ring = (y: number, r: number, tw = 0) => Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + tw, k = 1 + 0.12 * Math.sin(i * 2.7 + seed * 1.9);
      return [Math.cos(a) * r * k, y, Math.sin(a) * r * k];
    });
    const rows = [ring(-1.35, 0.02), ring(-0.35, 0.86), ring(0.55, 1), ring(1.15, 0.6, 0.12), ring(1.9 + 0.1 * Math.sin(seed), 0.02)];
    const face = (a: number[], b: number[], c: number[], i: number) => {
      const y = (a[1] + b[1] + c[1]) / 3, t = Math.min(1, Math.max(0, (y + 1.35) / 3.2)), k = 0.62 + 0.38 * (((i * 7 + seed) % 5) / 4);
      for (const v of [a, b, c]) {
        pos.push(...v);
        col.push((0.24 + 0.5 * t) * k, (0.1 + 0.42 * t * t) * k, (0.62 + 0.38 * t) * k);
        uv.push(v[0], v[1]);
      }
    };
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) {
      const e = (i + 1) % n;
      face(rows[j][i], rows[j + 1][i], rows[j][e], i + j * 3);
      face(rows[j][e], rows[j + 1][i], rows[j + 1][e], i + j * 3 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  });
}

/** Стоячий камень алтаря: сужается кверху, скол на вершине (или ровный верх под перемычку), руны светятся на лице (+z). */
export function runeStone(h: number, seed: number, flat: boolean): THREE.Group {
  const g = new THREE.Group();
  const k = seed % 3, H = Math.round(h * 100) / 100;
  const top: Pt[] = flat ? [[0.205, H], [-0.205, H]] : k ? [[0.2, H - 0.12], [0.05, H + 0.14], [-0.19, H]] : [[0.19, H + 0.02], [-0.04, H + 0.16], [-0.2, H - 0.1]];
  g.add(part(plate(`runeSt|${H}|${flat ? 'f' : k}`, [[-0.25, -0.05], [0.25, -0.05], [0.235, H * 0.45], ...top, [-0.23, H * 0.5]], 0.3, 0.035), [0x9c968e, 0x928e8a, 0xa29a90][k], { map: rockTex(), outline: false }));
  const runes = new THREE.Mesh(runeLine(`shr${seed % 4}|${H}`, 3, H * 0.34, H * 0.84, 0.085, 0.152), toon(0xc8a0ff, { emissive: 0x9a6aff, emissiveIntensity: 1.5 }));
  g.add(runes);
  if (fine()) {
    g.add(part(boulderGeo(seed % 9, true, true), 0x86888a, { pos: [0.2, 0.03, 0.17], scale: [0.16, 0.11, 0.13], rot: [0, seed, 0], map: rockTex(), vertexColors: true, outline: false }));
    g.add(part(boulderGeo((seed + 4) % 9, true, true), 0x7e8288, { pos: [-0.24, 0.02, 0.1], scale: [0.12, 0.09, 0.11], rot: [0, seed * 2, 0], map: rockTex(), vertexColors: true, outline: false }));
  }
  return g;
}

/** Знак будущего дома на табличке стройки: наковальня, щит, солнце, кристалл, монета с короной. */
const SITE_SIGN: Record<string, { col: number; pts: Pt[] }> = {
  forge: { col: 0x3c4048, pts: [[-0.2, 0.1], [0.13, 0.1], [0.13, 0.03], [0.05, -0.01], [0.045, -0.07], [0.11, -0.12], [-0.11, -0.12], [-0.045, -0.07], [-0.05, 0], [-0.13, 0.03]] },
  armory: { col: 0x3a62b8, pts: [[-0.12, 0.13], [0, 0.155], [0.12, 0.13], [0.115, 0], [0.07, -0.09], [0, -0.155], [-0.07, -0.09], [-0.115, 0]] },
  temple: { col: 0xd8962a, pts: Array.from({ length: 16 }, (_, i): Pt => [Math.sin((i / 16) * Math.PI * 2) * (i % 2 ? 0.085 : 0.155), Math.cos((i / 16) * Math.PI * 2) * (i % 2 ? 0.085 : 0.155)]) },
  shrine: { col: 0x9a4ad0, pts: [[0, 0.165], [0.075, 0.05], [0.055, -0.09], [0, -0.155], [-0.055, -0.09], [-0.075, 0.05]] },
  bank: { col: 0xd89a24, pts: [[-0.14, -0.1], [0.14, -0.1], [0.17, 0.09], [0.08, 0.005], [0, 0.14], [-0.08, 0.005], [-0.17, 0.09]] },
};

/** Участок под дом: размеченный колышками с верёвкой, начатая кладка, штабель досок, козлы с бревном, куча земли с лопатой и табличка. */
export function buildingSite(kind: string, w: number): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex(), rock = rockTex();
  const hx = w / 2, hz = w / 2.4;
  // Колышки с затёсанным верхом и провисшая верёвка
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    g.add(part(G.cyl(0.045, 0.055, 0.66, 7), OAK, { pos: [x * hx, 0.33, z * hz], rot: [z * 0.05, x, x * 0.04], map: wood, outline: false }));
    g.add(part(G.cone(0.046, 0.09, 7), 0xb88a54, { pos: [x * hx, 0.7, z * hz], rot: [z * 0.05, x, x * 0.04], outline: false }));
    if (fine()) for (const y of [0.55, 0.575]) g.add(part(G.torus(0.056, 0.011, Math.PI * 2, 4, 10), 0xd8c698, { pos: [x * hx, y, z * hz], rot: [Math.PI / 2, 0.1, 0], outline: false }));
  }
  const rope = (len: number) => tube(`siteRope${len.toFixed(2)}`, [[-len / 2, 0, 0], [-len / 4, -0.045, 0], [0, -0.06, 0], [len / 4, -0.045, 0], [len / 2, 0, 0]], 0.012, 0.012, 5, 10);
  for (const s of [-1, 1]) {
    g.add(part(rope(w), 0xd8c698, { pos: [0, 0.56, s * hz], outline: false }));
    g.add(part(rope(hz * 2), 0xd8c698, { pos: [s * hx, 0.56, 0], rot: [0, Math.PI / 2, 0], outline: false }));
  }
  // Кладка: первый ряд с проёмом под дверь, второй — только в дальнем углу
  const lay = (len: number, at: (u: number) => [number, number], ry: number, y: number, from: number, to: number, seed: number) => {
    const n = Math.max(2, Math.round(len / 0.4)), k = len / n;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      if (u < from || u > to) continue;
      const j = Math.sin(i * 12.9 + seed * 7.7), [x, z] = at(u);
      g.add(part(block(k - 0.02, 0.19, 0.25, 0.028), shadeHex(0x9c968c, 0.94 + j * 0.1), { pos: [x, y + j * 0.008, z], rot: [0, ry + j * 0.05, 0], map: rock, outline: false }));
    }
  };
  const fx = hx - 0.34, fz = hz - 0.32;
  const back = (u: number): [number, number] => [(u - 0.5) * 2 * fx, -fz], front = (u: number): [number, number] => [(u - 0.5) * 2 * fx, fz];
  lay(fx * 2, back, 0, 0.09, 0, 1, 1);
  lay(fx * 2, back, 0, 0.28, 0, 0.62, 2);
  lay(fx * 2, front, 0, 0.09, 0, 0.3, 3);
  lay(fx * 2, front, 0, 0.09, 0.72, 1, 4);
  for (const s of [-1, 1]) {
    const side = (u: number): [number, number] => [s * (fx + 0.02), -fz + 0.26 + u * (fz * 2 - 0.52)];
    lay(fz * 2 - 0.52, side, Math.PI / 2, 0.09, 0, s < 0 ? 1 : 0.7, 5 + s);
    if (s < 0) lay(fz * 2 - 0.52, side, Math.PI / 2, 0.28, 0, 0.45, 8);
  }
  // Камни россыпью у недоделанной стены
  for (const [x, z, k] of [[fx - 0.1, fz - 0.42, 0.15], [fx + 0.12, fz - 0.16, 0.12], [fx - 0.34, fz - 0.24, 0.11]])
    g.add(part(boulderGeo(2 + Math.round(k * 40), false, true), 0x958f86, { pos: [x, k * 0.6, z], scale: [k, k * 0.85, k], rot: [0, x * 7, 0], map: rock, vertexColors: true, outline: false }));
  // Куча земли с воткнутой лопатой
  g.add(part(boulderGeo(5, false, true), 0x7c5634, { pos: [fx - 0.52, 0.03, -fz + 0.62], scale: [0.4, 0.3, 0.34], vertexColors: true, outline: false }));
  const spade = new THREE.Group();
  spade.add(part(G.cyl(0.016, 0.018, 0.82, 7), 0x8a6238, { pos: [0, 0.62, 0], map: wood, outline: false }));
  spade.add(part(G.cyl(0.017, 0.017, 0.16, 7), 0x8a6238, { pos: [0, 1.03, 0], rot: [0, 0, Math.PI / 2], outline: false }));
  spade.add(part(plate('spade', [[-0.085, 0.13], [0.085, 0.13], [0.09, -0.02], [0, -0.14], [-0.09, -0.02]], 0.014, 0.004), 0x8a9098, { pos: [0, 0.13, 0], metal: 0.75, rough: 0.4, outline: false }));
  spade.position.set(fx - 0.5, 0.14, -fz + 0.6);
  spade.rotation.set(-0.18, 0.5, 0.2);
  g.add(spade);
  // Козлы с распиленным бревном
  const horse = new THREE.Group();
  for (const s of [-1, 1]) for (const k of [-1, 1]) horse.add(part(G.box(0.05, 0.74, 0.05), OAK, { pos: [s * 0.3, 0.29, 0], rot: [k * 0.62, 0, 0], map: wood, outline: false }));
  horse.add(part(G.box(0.6, 0.04, 0.04), DARK, { pos: [0, 0.2, 0], map: wood, outline: false }));
  horse.add(part(G.cyl(0.085, 0.09, 1.05, 12), 0x8a6844, { pos: [0.04, 0.47, 0], rot: [0, 0, Math.PI / 2], map: wood, outline: false }));
  for (const x of [-0.487, 0.567]) horse.add(part(G.cyl(0.082, 0.082, 0.006, 12), 0xe0bc84, { pos: [x, 0.47, 0], rot: [0, 0, Math.PI / 2], outline: false }));
  if (fine()) {
    horse.add(part(plate('saw', [[-0.3, 0.03], [0.26, 0.055], [0.26, -0.03], ...Array.from({ length: 13 }, (_, i): Pt => [0.24 - i * 0.045, i % 2 ? -0.03 : -0.045])], 0.008, 0), 0xb8c0c8, { pos: [0.2, 0.55, 0], rot: [0, Math.PI / 2, 0.1], metal: 0.85, rough: 0.3, outline: false }));
    for (let i = 0; i < 9; i++) horse.add(part(G.box(0.05, 0.006, 0.02), 0xe8cc98, { pos: [0.2 + Math.sin(i * 2.4) * 0.16, 0.012, Math.cos(i * 1.7) * 0.18], rot: [0, i, 0], outline: false }));
  }
  horse.position.set(-fx * 0.42, 0, 0.02);
  horse.rotation.y = 0.35;
  g.add(horse);
  // Штабель досок на подкладках
  const pile = new THREE.Group();
  for (const s of [-1, 1]) pile.add(part(G.box(0.09, 0.08, 0.62), DARK, { pos: [s * 0.45, 0.04, 0], map: wood, outline: false }));
  for (let y = 0; y < 3; y++) for (let i = 0; i < (y < 2 ? 4 : 3); i++) {
    const j = Math.sin(y * 5.1 + i * 3.3);
    pile.add(part(G.box(0.045, 1.36, 0.13), shadeHex(0xc8975a, 0.92 + (j + 1) * 0.08), { pos: [j * 0.05, 0.105 + y * 0.05, -0.22 + i * 0.145], rot: [0, j * 0.025, Math.PI / 2], map: wood, outline: false }));
  }
  pile.position.set(hx * 0.62, 0, hz + 0.45);
  pile.rotation.y = 0.14;
  g.add(pile);
  // Табличка: что здесь будет
  const sign = new THREE.Group(), S = SITE_SIGN[kind] ?? SITE_SIGN.forge;
  sign.add(part(G.cyl(0.045, 0.055, 1.2, 8), DARK, { pos: [0, 0.6, -0.03], map: wood, outline: false }));
  for (const y of [-0.13, 0.13]) sign.add(part(G.box(0.245, 0.64, 0.045), y > 0 ? 0xc89c62 : 0xb98c54, { pos: [0, 1.02 + y, 0.02], rot: [0, 0, Math.PI / 2 + y * 0.06], map: wood, outline: false }));
  for (const s of [-1, 1]) sign.add(part(G.box(0.05, 0.56, 0.03), OAK, { pos: [s * 0.25, 1.02, 0.052], map: wood, outline: false }));
  sign.add(part(plate(`siteSign${kind}`, S.pts, 0.02, 0.005), S.col, { pos: [0, 1.02, 0.056], metal: 0.25, rough: 0.55, outline: false }));
  sign.position.set(-hx * 0.72, 0, hz + 0.32);
  sign.rotation.set(0, 0.16, 0.03);
  g.add(sign);
  return g;
}
