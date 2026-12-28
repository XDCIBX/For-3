import * as THREE from 'three';
import { G, glow, haloGlow, part, toon } from './toon';
import { barkTex, leatherTex, metalTex, rockTex, woodTex } from './textures';
import { fine } from './details';
import { block, lathe, tube, type Pt } from './forge';
import { featherGeo } from './garments';
import { both, chips, fbm3, horn, noise3, sculpt, type Clay, type V3 } from './sculpt';

/**
 * Рукотворные помощники: каменный голем и резной тотем призывателя, турель гнома. Каждый — группа с подвижными частями;
 * оживляет их MinionModel (minions.ts).
 */

const ss = THREE.MathUtils.smoothstep;
const joint = (parent: THREE.Object3D, x: number, y: number, z: number) => {
  const g = new THREE.Group();
  g.userData.anim = true;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
/** Чистый свет: руны, глаза, сердцевина. */
const light = (hex: number, k = 1.3) => toon(hex, { emissive: hex, emissiveIntensity: k });

// ================================================================== Голем

export interface GolemRig {
  body: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  arms: THREE.Group[];
  elbows: THREE.Group[];
  legs: THREE.Group[];
  knees: THREE.Group[];
}

const ROCK = new THREE.Color(0x8c8578), DEEP = new THREE.Color(0x4a463f), EDGE = new THREE.Color(0xb8b0a0), MOSS = new THREE.Color(0x5c8a34), MOSS2 = new THREE.Color(0x86a848), LICHEN = new THREE.Color(0xb0a468);

/** Глыба: сколотые грани, трещины, мох на верхних сторонах. dy — высота куска в позе сборки (снизу камень темнее). */
function stone(key: string, clay: Clay[], o: { cell?: number; moss?: number; dy?: number; calm?: (x: number, y: number, z: number) => number } = {}): THREE.Mesh {
  const { moss = 0.5, dy = 0, calm } = o;
  const seedX = key.length * 3.7 + key.charCodeAt(0);
  return part(sculpt(`golem|${key}`, clay, {
    cell: o.cell ?? 0.025, col: 0xffffff, uv: 1.3, ao: 0.85, reach: 0.09,
    bump: (x, y, z) => {
      const k = calm ? 1 - calm(x, y, z) : 1;
      const crack = 1 - ss(Math.abs(noise3(x * 5 + seedX, y * 5, z * 5)), 0, 0.075);
      return k * (chips(x + seedX, y, z, 4.4) * 0.04 + fbm3(x * 9, y * 9, z * 9 + seedX) * 0.008 - crack * 0.013);
    },
    paint: (c, x, y, z, n, open) => {
      const f = fbm3(x * 4 + seedX, y * 4, z * 4);
      c.copy(ROCK).lerp(DEEP, 0.3 + f * 0.35 + (1 - ss(y + dy, 0.1, 0.9)) * 0.28);
      // Прослойки в камне, светлые сколы на рёбрах
      c.multiplyScalar(1 + 0.12 * Math.sin((y + dy) * 26 + f * 7));
      c.lerp(EDGE, ss(open, 0.72, 0.98) * 0.4);
      const wet = noise3(x * 11 + 3, y * 11, z * 11 + seedX) * 0.5 + f;
      const up = ss(n.y + wet * 0.55, 0.62, 0.95) * moss * 1.6;
      if (up > 0) c.lerp(wet > 0.1 ? MOSS2 : MOSS, Math.min(0.95, up)).multiplyScalar(0.85 + open * 0.25);
      else if (wet > 0.52) c.lerp(LICHEN, 0.45);
    },
  }), 0xffffff, { map: fine() ? rockTex() : undefined, rough: 0.94, outline: false });
}

/** Руна на груди: круг и волна духа внутри. Точки на плоскости груди. */
const RUNE: V3[][] = [
  Array.from({ length: 25 }, (_, i): V3 => { const a = (i / 24) * Math.PI * 2; return [Math.sin(a) * 0.155, 1.4 + Math.cos(a) * 0.155, 0]; }),
  Array.from({ length: 13 }, (_, i): V3 => { const t = i / 12, a = 0.6 + t * 4.6; return [Math.cos(a) * (0.085 - t * 0.06), 1.4 + Math.sin(a) * (0.085 - t * 0.06), 0]; }),
];
const CHEST_Z = 0.385;

export function buildGolem(root: THREE.Group, spirit: number): GolemRig {
  const body = joint(root, 0, 0.95, 0);
  const chest = joint(body, 0, 0.12, 0);
  const at = (y: number): number => y - 1.07;
  const lit = light(spirit);
  /** Свет духа держит камни вместе: виден в щелях суставов. */
  const core = (parent: THREE.Object3D, p: V3, s: V3) => {
    const m = new THREE.Mesh(G.sphere(1, 12, 9), lit);
    m.position.set(...p);
    m.scale.set(...s);
    parent.add(m);
  };
  // Таз
  body.add(stone('hips', both([
    { a: [0, 0.0, 0], box: [0.2, 0.09, 0.13], r: 0.1 },
    { a: [0.2, -0.03, 0.0], s: [0.17, 0.15, 0.19], k: 0.04 },
    { a: [0, -0.1, 0.09], s: [0.14, 0.13, 0.12], k: 0.04 },
  ]), { dy: 0.95, moss: 0.25 }));
  core(body, [0, 0.17, 0], [0.21, 0.1, 0.17]);
  // Грудь и плечи: светящаяся руна в глубокой борозде
  const groove: Clay[] = [];
  if (fine()) for (const line of RUNE) for (let i = 0; i < line.length - 1; i++) groove.push({ a: [line[i][0], at(line[i][1]), CHEST_Z], b: [line[i + 1][0], at(line[i + 1][1]), CHEST_Z], r: 0.03, k: 0.006, cut: true });
  chest.add(stone('chest', [
    ...both([
      { a: [0, at(1.44), 0], box: [0.3, 0.19, 0.17], r: 0.13 },
      { a: [0, at(1.24), 0.03], box: [0.22, 0.09, 0.14], r: 0.1, k: 0.06 },
      { a: [0, at(1.42), 0.2], s: [0.29, 0.25, 0.19], k: 0.05 },
      { a: [0.5, at(1.66), -0.02], s: [0.24, 0.19, 0.25], rot: [0, 0, -0.35], k: 0.03 },
      { a: [0.2, at(1.66), -0.2], s: [0.24, 0.19, 0.2], k: 0.04 },
    ]),
    { a: [0.12, at(1.78), -0.22], s: [0.2, 0.15, 0.16], rot: [0.3, 0.4, 0.3], k: 0.02 },
    ...groove,
  ], { dy: 1.07, moss: 0.75, calm: (x, y, z) => ss(z, 0.2, 0.3) * (1 - ss(Math.hypot(x, y - at(1.4)), 0.2, 0.3)) }));
  const rune = new THREE.Group();
  rune.position.set(0, at(1.4), 0);
  RUNE.forEach((line, i) => rune.add(new THREE.Mesh(tube(`golemRune${i}`, line.map((p): V3 => [p[0], p[1] - 1.4, CHEST_Z - 0.04]), 0.019, i ? 0.008 : 0.019, 6, i ? 20 : 36), lit)));
  chest.add(rune);

  // Голова: тяжёлый лоб, глаза из-под него, каменная челюсть
  const head = joint(chest, 0, at(1.83), 0.13);
  head.add(stone('head', both([
    { a: [0, 0.12, 0], box: [0.11, 0.09, 0.1], r: 0.07 },
    { a: [0, 0.165, 0.13], box: [0.15, 0.018, 0.035], r: 0.035, k: 0.02 },
    { a: [0, -0.035, 0.06], box: [0.09, 0.035, 0.1], r: 0.045, k: 0.02 },
    { a: [0, 0.09, 0.17], box: [0.018, 0.045, 0.018], r: 0.022, k: 0.02 },
    { a: [0.13, 0.05, 0.07], s: [0.06, 0.08, 0.1], k: 0.02 },
    { a: [0.082, 0.115, 0.19], s: [0.05, 0.03, 0.055], k: 0.01, cut: true },
    { a: [0, 0.026, 0.19], b: [0.1, 0.03, 0.16], r: 0.012, k: 0.008, cut: true },
  ]), { cell: 0.016, dy: 1.83, moss: 0.65, calm: (x, y, z) => ss(z, 0.08, 0.14) * 0.75 }));
  for (const s of [-1, 1]) core(head, [s * 0.082, 0.112, 0.145], [0.036, 0.019, 0.022]);
  core(head, [0, -0.06, -0.02], [0.12, 0.06, 0.11]);
  if (fine()) {
    // Росток и грибы на плечах — камень давно лежал в лесу
    const stem = tube('golemStem', [[0, 0, 0], [0.01, 0.07, 0.01], [0.035, 0.14, 0]], 0.009, 0.005, 5, 8);
    const sprout = joint(chest, -0.5, at(1.84), 0.02);
    sprout.add(part(stem, 0x6a8a3a, { rough: 0.8, outline: false }));
    for (const [a, l] of [[0.4, 0.15], [2.7, 0.13], [4.4, 0.1]] as const) sprout.add(part(featherGeo(l, 0.075, 0.35, 0), 0x7cbc4a, { side: THREE.DoubleSide, rough: 0.7, outline: false, pos: [0.034, 0.138, 0], rot: [0.95, a, 0] }));
    for (const [x, y, z, k] of [[0.55, 1.83, 0.08, 1], [0.6, 1.81, -0.02, 0.75], [0.49, 1.85, -0.06, 0.6]] as const) {
      chest.add(part(lathe('golemShroom', [[0.001, 0.075], [0.028, 0.068], [0.045, 0.045], [0.044, 0.038], [0.014, 0.04], [0.013, 0], [0.018, -0.02]], 12), 0xffffff, { pos: [x, at(y), z], scale: k, rough: 0.6, outline: false }));
      chest.add(part(lathe('golemCap', [[0.001, 0.079], [0.029, 0.071], [0.047, 0.046]], 12), 0xc0502e, { pos: [x, at(y), z], scale: k, rough: 0.5, outline: false }));
    }
  }

  const arms: THREE.Group[] = [], elbows: THREE.Group[] = [], legs: THREE.Group[] = [], knees: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'L' : 'R';
    const arm = joint(chest, s * 0.66, at(1.58), 0);
    core(arm, [-s * 0.05, -0.02, 0], [0.13, 0.12, 0.13]);
    arm.add(stone(`arm${side}`, [
      { a: [s * 0.02, -0.21, 0], box: [0.075, 0.1, 0.085], r: 0.06 },
      { a: [s * 0.06, -0.12, 0.02], s: [0.13, 0.11, 0.14], k: 0.03 },
    ], { dy: 1.6, moss: 0.4 }));
    const elbow = joint(arm, s * 0.03, -0.43, 0);
    core(elbow, [0, 0, 0], [0.1, 0.085, 0.1]);
    elbow.add(stone(`fore${side}`, [
      { a: [s * 0.02, -0.25, 0.02], box: [0.11, 0.13, 0.12], r: 0.08 },
      { a: [s * 0.06, -0.14, -0.02], s: [0.17, 0.12, 0.17], k: 0.03 },
      { a: [0, -0.5, 0.05], box: [0.12, 0.075, 0.1], r: 0.06, k: 0.015 },
      ...[-1.5, -0.5, 0.5, 1.5].flatMap((i): Clay[] => [
        { a: [i * 0.082, -0.53, 0.17], box: [0.021, 0.035, 0.03], r: 0.022, k: 0.008 },
        { a: [i * 0.08, -0.6, 0.12], box: [0.02, 0.024, 0.045], r: 0.022, k: 0.012 },
      ]),
      { a: [-s * 0.18, -0.46, 0.1], b: [-s * 0.15, -0.58, 0.18], r: 0.052, r2: 0.04, k: 0.015 },
    ], { dy: 1.15, moss: 0.35 }));
    arms.push(arm);
    elbows.push(elbow);

    const leg = joint(body, s * 0.23, -0.12, 0);
    core(leg, [0, 0.01, 0], [0.12, 0.09, 0.13]);
    leg.add(stone(`thigh${side}`, [{ a: [s * 0.01, -0.18, 0.01], box: [0.085, 0.085, 0.09], r: 0.065 }], { dy: 0.83, moss: 0.2 }));
    const knee = joint(leg, s * 0.015, -0.38, 0.01);
    core(knee, [0, 0, 0], [0.095, 0.075, 0.1]);
    knee.add(stone(`shin${side}`, [
      { a: [0, -0.16, 0], box: [0.1, 0.09, 0.1], r: 0.07 },
      { a: [0, -0.365, 0.05], box: [0.125, 0.03, 0.17], r: 0.055, k: 0.03 },
      ...[-1, 0, 1].map((i): Clay => ({ a: [i * 0.1, -0.385, 0.25], s: [0.062, 0.055, 0.075], k: 0.012 })),
    ], { dy: 0.45, moss: 0.25 }));
    legs.push(leg);
    knees.push(knee);
  }
  return { body, chest, head, arms, elbows, legs, knees };
}

// ================================================================== Тотем

export interface TotemRig {
  top: THREE.Group;
  /** Духи, что кружат вокруг столба. */
  wisps: THREE.Group;
  charms: THREE.Group[];
}

const WOOD = new THREE.Color(0x8a5c34), WOOD_D = new THREE.Color(0x4a2c18), WOOD_L = new THREE.Color(0xb8874e);
const RED = new THREE.Color(0xa8322a), TEAL = new THREE.Color(0x2a8a98), OCHRE = new THREE.Color(0xd0983a), WHITE = new THREE.Color(0xe4d8bc), INK = new THREE.Color(0x1c1210);

/** Три зверя один над другим: медведь держит сову, над ними — ворон с раскрытыми крыльями. */
function pole(): Clay[] {
  return both([
    { a: [0, 0, 0], b: [0, 1.62, 0], r: 0.25, r2: 0.2, k: 0.03 },
    // Медведь
    { a: [0, 0.4, 0.05], s: [0.29, 0.26, 0.26], k: 0.04 },
    { a: [0, 0.33, 0.28], s: [0.13, 0.1, 0.13], k: 0.03 },
    { a: [0, 0.385, 0.4], s: [0.05, 0.035, 0.03], k: 0.012 },
    { a: [0, 0.27, 0.36], s: [0.1, 0.014, 0.08], k: 0.01, cut: true },
    { a: [0.05, 0.53, 0.25], b: [0.17, 0.555, 0.19], r: 0.03, r2: 0.035, k: 0.02 },
    { a: [0.105, 0.475, 0.262], s: [0.042, 0.032, 0.035], k: 0.008, cut: true },
    { a: [0.105, 0.475, 0.235], r: 0.031, k: 0.004 },
    { a: [0.235, 0.6, 0.04], s: [0.08, 0.08, 0.05], k: 0.02 },
    { a: [0.24, 0.605, 0.085], s: [0.045, 0.045, 0.03], k: 0.01, cut: true },
    { a: [0.27, 0.2, 0.02], b: [0.13, 0.12, 0.27], r: 0.07, r2: 0.07, k: 0.025 },
    ...[0, 1, 2].map((i): Clay => ({ a: [0.09 + i * 0.045, 0.1, 0.33 - i * 0.012], s: [0.018, 0.035, 0.03], k: 0.008 })),
    // Сова
    { a: [0, 0.9, 0.02], s: [0.255, 0.24, 0.235], k: 0.03 },
    { a: [0.105, 0.96, 0.2], s: [0.108, 0.108, 0.06], rot: [0, 0.35, 0], k: 0.015 },
    { a: [0.112, 0.96, 0.262], s: [0.07, 0.07, 0.03], rot: [0, 0.35, 0], k: 0.006, cut: true },
    { a: [0.105, 0.96, 0.225], r: 0.036, k: 0.004 },
    { a: [0, 0.95, 0.25], b: [0, 0.84, 0.315], r: 0.042, r2: 0.012, k: 0.012 },
    { a: [0.06, 1.05, 0.2], b: [0.2, 1.15, 0.11], r: 0.035, r2: 0.022, k: 0.02 },
    { a: [0.25, 0.86, 0.05], s: [0.055, 0.17, 0.13], rot: [0.1, 0.2, 0.08], k: 0.02 },
    // Ворон
    { a: [0, 1.38, 0.02], s: [0.22, 0.24, 0.22], k: 0.03 },
    { a: [0, 1.425, 0.17], b: [0, 1.405, 0.36], r: 0.092, r2: 0.058, k: 0.03 },
    { a: [0, 1.4, 0.37], b: [0, 1.345, 0.455], r: 0.05, r2: 0.016, k: 0.02 },
    { a: [0, 1.385, 0.34], s: [0.12, 0.009, 0.13], rot: [0.12, 0, 0], k: 0.006, cut: true },
    { a: [0.04, 1.52, 0.2], b: [0.15, 1.545, 0.12], r: 0.026, r2: 0.03, k: 0.018 },
    { a: [0.1, 1.475, 0.196], s: [0.036, 0.026, 0.03], k: 0.008, cut: true },
    { a: [0.1, 1.475, 0.17], r: 0.027, k: 0.004 },
    // Пояса между зверями
    { a: [0, 0.665, 0], s: [0.275, 0.02, 0.265], k: 0.01 },
    { a: [0, 1.165, 0], s: [0.25, 0.02, 0.24], k: 0.01 },
    { a: [0, 1.62, 0], s: [0.2, 0.035, 0.2], k: 0.015 },
  ]);
}

export function buildTotem(root: THREE.Group, spirit: number): TotemRig {
  root.add(part(sculpt('totem', pole, {
    cell: 0.0165, col: 0xffffff, uv: 1.6, ao: 0.9, reach: 0.05, floor: 0,
    bump: (x, y, z) => {
      const a = Math.atan2(x, z);
      // Следы стамески: косые грани, вертикальные трещины сухого дерева; перья совы и ворона — чешуёй
      const cut = Math.sin(a * 13 + noise3(x * 4, y * 3, z * 4) * 3) * 0.0022;
      const crack = -0.012 * (1 - ss(Math.abs(noise3(a * 2.6, y * 1.1, 3.3)), 0, 0.045));
      let f = 0;
      const back = 1 - ss(z, 0.02, 0.14);
      if ((y > 0.7 && y < 0.87) || (y > 0.7 && y < 1.12 && back > 0) || (y > 1.2 && y < 1.34) || (y > 1.2 && back > 0)) {
        const row = Math.floor(y / 0.052), v = y / 0.052 - row, u = ((a * 3.4 + (row % 2) * 0.5) % 1 + 1) % 1;
        f = 0.012 * (1 - Math.hypot((u - 0.5) * 1.5, (1 - v) * 0.9)) * Math.max(back, z > 0.1 ? 0.8 : 0.5);
      }
      return cut + crack + f;
    },
    paint: (c, x, y, z, n, open) => {
      const a = Math.atan2(x, z), ax = Math.abs(x);
      const grain = noise3(a * 9, y * 2.2, 1.7) * 0.5 + noise3(a * 22, y * 5, 4.4) * 0.3;
      c.copy(WOOD).lerp(grain > 0 ? WOOD_L : WOOD_D, Math.min(0.75, Math.abs(grain) * 1.1));
      // Краска выцвела и облупилась: держится в глубине резьбы, на рёбрах стёрта
      const worn = 1 - ss(open + noise3(x * 17, y * 17, z * 17) * 0.35, 0.82, 1.15) * 0.8;
      const dye = (k: THREE.Color, w: number) => c.lerp(k, Math.min(1, Math.max(0, w)) * worn);
      const band = (y0: number, w: number) => 1 - ss(Math.abs(y - y0), w * 0.6, w);
      dye(TEAL, band(0.665, 0.026));
      dye(RED, band(1.165, 0.026));
      dye(OCHRE, band(1.62, 0.045));
      const near = (px: number, py: number, pz: number, r: number) => 1 - ss(Math.hypot(ax - px, y - py, z - pz), r * 0.8, r);
      // Медведь: красные надбровья и уши, тёмный нос, белые когти
      dye(RED, near(0.11, 0.545, 0.22, 0.095) * ss(y, 0.505, 0.52));
      dye(RED, near(0.24, 0.605, 0.07, 0.05));
      c.lerp(INK, near(0, 0.385, 0.41, 0.055));
      dye(WHITE, near(0.13, 0.09, 0.34, 0.075) * ss(z, 0.315, 0.33));
      c.lerp(INK, near(0.105, 0.475, 0.25, 0.046) * 0.85);
      // Сова: охристые диски глаз, бирюзовые брови
      dye(WHITE, near(0.112, 0.96, 0.24, 0.115) * (1 - near(0.112, 0.96, 0.24, 0.078)));
      dye(OCHRE, near(0, 0.88, 0.3, 0.075));
      dye(TEAL, near(0.13, 1.1, 0.15, 0.1) * ss(y, 1.055, 1.075));
      c.lerp(INK, near(0.112, 0.96, 0.25, 0.076) * 0.8);
      dye(TEAL, ss(y, 0.72, 0.76) * (1 - ss(y, 1.02, 1.08)) * (1 - ss(z, 0.02, 0.1)) * 0.65);
      // Ворон: синеватая голова, охристый клюв
      dye(TEAL, ss(y, 1.44, 1.48) * (1 - ss(z, 0.16, 0.2)) * 0.8);
      dye(OCHRE, ss(z, 0.235, 0.26) * ss(y, 1.28, 1.3) * 1.1);
      c.lerp(INK, near(0.1, 1.475, 0.185, 0.042) * 0.85);
      c.multiplyScalar(0.92 + n.y * 0.08);
    },
  }), 0xffffff, { map: fine() ? barkTex() : undefined, rough: 0.82, outline: false }));
  const eye = light(spirit, 1.1);
  for (const [x, y, z, r] of [[0.105, 0.475, 0.262, 0.014], [0.108, 0.96, 0.258, 0.018], [0.103, 1.475, 0.193, 0.012]] as const) for (const s of [-1, 1]) {
    const m = new THREE.Mesh(G.sphere(1, 8, 6), eye);
    m.position.set(s * x, y, z);
    m.scale.setScalar(r);
    root.add(m);
  }
  // Крылья ворона: резные доски-перья, крашенные рядами
  for (const s of [-1, 1]) {
    const wing = sculpt(`totemWing|${s}`, () => {
      const out: Clay[] = [{ a: [s * 0.05, 0, 0], b: [s * 0.52, 0.12, 0], r: 0.05, r2: 0.026, k: 0.02 }];
      for (let i = 0; i < 6; i++) {
        const t = i / 5, x = 0.1 + t * 0.42, y = 0.02 + t * 0.1, L = 0.2 + Math.sin(t * 2.6 + 0.4) * 0.13;
        out.push({ a: [s * (x + 0.04 * t), y - L / 2, -0.004 * i], box: [0.03, L / 2, 0.006], r: 0.016, rot: [0, 0, s * (0.12 + t * 0.62)], k: 0.004 });
      }
      return out;
    }, {
      cell: 0.0145, col: 0xffffff, uv: 2, ao: 0.8, reach: 0.03,
      paint: (c, x, y, _z, _n, open) => {
        const d = 0.02 + ((Math.abs(x) - 0.1) / 0.42) * 0.1 - y;
        c.copy(WOOD).lerp(WOOD_D, 0.3 + noise3(x * 30, y * 6, 1) * 0.4);
        const worn = 1 - ss(open + noise3(x * 19, y * 19, 2) * 0.3, 0.86, 1.15) * 0.7;
        c.lerp(d < 0.035 ? OCHRE : d < 0.13 ? RED : d < 0.21 ? WHITE : TEAL, 0.85 * worn);
      },
    });
    root.add(part(wing, 0xffffff, { map: fine() ? woodTex() : undefined, rough: 0.8, outline: false, pos: [s * 0.16, 1.33, -0.06], rot: [0, -s * 0.16, s * 0.1] }));
  }
  const charms: THREE.Group[] = [];
  if (fine()) {
    // Верёвка с перьями и бусами, у подножия — камни
    root.add(part(G.torus(0.236, 0.017, Math.PI * 2, 8, 30), 0xb09468, { map: leatherTex(), pos: [0, 1.2, 0], rot: [Math.PI / 2 + 0.06, 0, 0], rough: 0.9, outline: false }));
    for (const [a, l, col] of [[0.95, 0.2, 0xe8dcc4], [1.25, 0.17, 0x2a8a98], [-1.0, 0.2, 0xe8dcc4], [-1.35, 0.16, 0xa8322a], [2.6, 0.18, 0x2a8a98], [-2.5, 0.2, 0xe8dcc4]] as const) {
      const ch = joint(root, Math.sin(a) * 0.25, 1.19, Math.cos(a) * 0.25);
      ch.rotation.y = a;
      ch.add(part(G.cyl(0.004, 0.004, 0.07, 5), 0xb09468, { pos: [0, -0.035, 0], outline: false }));
      ch.add(part(G.sphere(0.018, 8, 6), 0xd0983a, { pos: [0, -0.065, 0], rough: 0.4, outline: false }));
      ch.add(part(featherGeo(l, 0.055, 0.12), col, { side: THREE.DoubleSide, pos: [0, -0.075, 0], rot: [Math.PI, 0, 0], rough: 0.7, outline: false }));
      charms.push(ch);
    }
    const st: Clay[] = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + Math.sin(i * 5) * 0.12, r = 0.35 + (i % 3) * 0.03;
      st.push({ a: [Math.sin(a) * r, 0.03, Math.cos(a) * r], s: [0.085 + (i % 2) * 0.03, 0.06 + (i % 3) * 0.018, 0.08], rot: [0, a, 0], k: 0.008 });
    }
    root.add(stone('totemBase', st, { cell: 0.022, moss: 0.7 }));
  }
  // Навершие: корни-пальцы держат шар с духом
  const top = joint(root, 0, 1.9, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const p = (r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
    root.add(part(horn(`totemRoot|${i}`, [p(0.1, 1.6), p(0.2, 1.73), p(0.215, 1.88), p(0.14, 2.02)], 0.04, 0.008, { base: 0x5a3820, tip: 0x8a5c34, rings: 3, ridge: 0.06, seg: 10, round: 7 }), 0xffffff, { map: fine() ? barkTex() : undefined, rough: 0.8, outline: false }));
  }
  const orb = new THREE.Mesh(G.sphere(0.135, 18, 14), light(spirit, 0.62));
  top.add(orb, new THREE.Mesh(G.sphere(0.42, 16, 12), haloGlow(spirit, 0.22)));
  const wisps = joint(root, 0, 1.0, 0);
  if (fine()) for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const w = new THREE.Mesh(horn('totemWisp', [[0, 0, 0], [0.02, 0.01, -0.1], [0.0, 0.03, -0.2], [-0.05, 0.05, -0.3]], 0.026, 0.001, { base: 0xffffff, tip: 0xffffff, seg: 10, round: 8 }), glow(spirit, 0.5));
    w.position.set(Math.sin(a) * 0.52, [-0.35, 0.1, 0.45][i], Math.cos(a) * 0.52);
    w.rotation.y = a + Math.PI / 2;
    wisps.add(w);
  }
  return { top, wisps, charms };
}

// ================================================================== Турель

export interface TurretRig {
  /** Тренога: стоит на месте, пока башня крутится. */
  stand: THREE.Group;
  head: THREE.Group;
  barrels: THREE.Group[];
  gear: THREE.Group;
  valve: THREE.Group;
}

const BRASS = 0xc89a44, IRON = 0x565c66, STEEL = 0x9aa2ac, OAK = 0x6a4426, COPPER = 0xb8683a;

/** Стержень от a к b с профилем вдоль длины (доля длины → радиус). */
function rod(key: string, a: V3, b: V3, prof: Pt[], col: number, o: Parameters<typeof part>[2] = {}, n = 12): THREE.Mesh {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length();
  const m = part(lathe(`rod|${key}|${L.toFixed(3)}`, prof.map(([r, t]): Pt => [r, t * L]), n), col, { outline: false, ...o });
  m.position.copy(A);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

export function buildTurret(root: THREE.Group): TurretRig {
  const met = { map: metalTex(), rough: 0.36, metal: 0.75, outline: false as const };
  const wood = { map: woodTex(), rough: 0.75, outline: false as const };
  const rivet = (parent: THREE.Object3D, p: V3, r = 0.013, col = BRASS) => fine() && parent.add(part(G.sphere(r, 8, 6), col, { ...met, map: undefined, pos: p }));
  const stand = joint(root, 0, 0, 0);
  // Тренога: дубовые ноги в железных оковах, у каждой распорка и лапа с шипом
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 3, s = Math.sin(a), c = Math.cos(a);
    const at = (r: number, y: number): V3 => [s * r, y, c * r];
    stand.add(rod('leg', at(0.1, 0.63), at(0.47, 0.06), [[0.046, 0], [0.05, 0.06], [0.042, 0.12], [0.036, 0.5], [0.032, 0.88], [0.036, 0.94], [0.03, 1]], OAK, wood));
    stand.add(rod('legTop', at(0.09, 0.645), at(0.2, 0.476), [[0.058, 0], [0.06, 0.1], [0.05, 0.2], [0.05, 0.85], [0.058, 0.9], [0.056, 1]], IRON, met));
    stand.add(rod('legLow', at(0.395, 0.176), at(0.475, 0.052), [[0.044, 0], [0.046, 0.12], [0.04, 0.3], [0.04, 1]], IRON, met));
    stand.add(rod('strut', at(0.03, 0.3), at(0.3, 0.32), [[0.014, 0], [0.014, 0.42], [0.024, 0.45], [0.024, 1]], STEEL, met, 8));
    stand.add(part(lathe('turretFoot', [[0.001, 0.07], [0.035, 0.066], [0.05, 0.045], [0.085, 0.03], [0.095, 0.012], [0.09, 0], [0.02, 0]], 14), IRON, { ...met, pos: at(0.485, 0) }));
    stand.add(part(G.sphere(0.034, 10, 8), BRASS, { ...met, pos: at(0.475, 0.07) }));
    rivet(stand, at(0.525, 0.032));
  }
  stand.add(part(lathe('turretPost', [[0.001, 0.2], [0.02, 0.205], [0.045, 0.24], [0.034, 0.3], [0.034, 0.42], [0.06, 0.48], [0.1, 0.55], [0.155, 0.6], [0.165, 0.64], [0.165, 0.665], [0.14, 0.68], [0.14, 0.7]], 20), IRON, met));
  stand.add(part(lathe('turretRing', [[0.2, 0.655], [0.215, 0.66], [0.215, 0.69], [0.2, 0.7], [0.1, 0.7]], 24), BRASS, met));
  if (fine()) for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    stand.add(part(G.box(0.026, 0.032, 0.03), BRASS, { ...met, pos: [Math.sin(a) * 0.225, 0.675, Math.cos(a) * 0.225], rot: [0, a, 0] }));
  }

  const head = joint(root, 0, 0.92, 0);
  // Вертлюг и кожух: клёпаный корпус со скошенным лбом, медная крыша
  head.add(part(lathe('turretYoke', [[0.13, -0.215], [0.13, -0.19], [0.085, -0.17], [0.075, -0.1]], 16), STEEL, met));
  const shell = both([
    { a: [0, 0, -0.03], box: [0.17, 0.11, 0.17], r: 0.035 },
    { a: [0, 0.02, 0.16], box: [0.15, 0.07, 0.03], r: 0.03, k: 0.03 },
    { a: [0, 0.125, -0.04], s: [0.17, 0.085, 0.18], k: 0.02 },
    { a: [0.215, 0.0, -0.03], s: [0.05, 0.085, 0.13], k: 0.012 },
    { a: [0.11, -0.005, 0.22], r: 0.07, k: 0.01, cut: true },
    { a: [0.19, 0.06, -0.03], box: [0.03, 0.004, 0.24], r: 0.003, k: 0.004, cut: true },
    { a: [0, 0.1, -0.03], box: [0.3, 0.004, 0.003], r: 0.003, k: 0.004, cut: true },
  ]);
  const cb = new THREE.Color(BRASS), cd = new THREE.Color(0x5a3a18), cg = new THREE.Color(0x4a8a74);
  head.add(part(sculpt('turretShell', shell, {
    cell: 0.0135, col: 0xffffff, uv: 2, ao: 0.85, reach: 0.03,
    paint: (c, x, y, z, _n, open) => {
      const f = fbm3(x * 9, y * 9, z * 9);
      c.copy(cb).multiplyScalar(0.95 + f * 0.2).lerp(cd, (1 - ss(open, 0.35, 0.75)) * 0.7);
      // Патина в углах
      if (open < 0.62 && f > 0.05) c.lerp(cg, 0.35);
    },
  }), 0xffffff, met));
  for (const s of [-1, 1]) for (const [y, z] of [[0.09, 0.12], [0.09, -0.02], [0.09, -0.17], [-0.105, 0.12], [-0.105, -0.17]] as const) rivet(head, [s * 0.207, y, z], 0.012, 0xe8c878);
  // Щитки по бокам стволов
  for (const s of [-1, 1]) head.add(part(block(0.012, 0.26, 0.2, 0.004), IRON, { ...met, pos: [s * 0.235, 0.01, 0.2], rot: [0, s * 0.32, 0] }));
  // Два ствола: кожух с кольцами охлаждения, дульный раструб, тёмный канал
  const barrels: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const b = joint(head, s * 0.11, -0.005, 0.18);
    b.add(part(lathe('turretBarrel', [[0.03, 0.02], [0.03, 0.5], [0.034, 0.52], [0.05, 0.56], [0.056, 0.575], [0.054, 0.585], [0.04, 0.585], [0.032, 0.56], [0.03, 0.4], [0.001, 0.4]], 18), 0x4a5058, { ...met, rot: [Math.PI / 2, 0, 0] }));
    b.add(part(lathe('turretJacket', [[0.052, 0], [0.056, 0.012], [0.056, 0.05], ...[0, 1, 2, 3, 4].flatMap((i): Pt[] => [[0.044, 0.06 + i * 0.05], [0.044, 0.085 + i * 0.05], [0.056, 0.09 + i * 0.05], [0.056, 0.105 + i * 0.05]]), [0.034, 0.325]], 18), STEEL, { ...met, rot: [Math.PI / 2, 0, 0] }));
    b.add(part(lathe('turretBand', [[0.034, 0.44], [0.044, 0.445], [0.044, 0.475], [0.034, 0.48]], 16), BRASS, { ...met, rot: [Math.PI / 2, 0, 0] }));
    barrels.push(b);
  }
  // Глаз-фонарь: латунный тубус, линза светится
  head.add(part(lathe('turretEye', [[0.052, 0], [0.056, 0.01], [0.056, 0.05], [0.064, 0.06], [0.064, 0.075], [0.05, 0.075], [0.046, 0.055], [0.001, 0.055]], 16), COPPER, { ...met, pos: [0, 0.085, 0.13], rot: [Math.PI / 2, 0, 0] }));
  const eye = new THREE.Mesh(G.sphere(0.043, 14, 10), toon(0xffa050, { emissive: 0xff6a1a, emissiveIntensity: 1.3 }));
  eye.position.set(0, 0.085, 0.186);
  eye.scale.z = 0.6;
  head.add(eye);
  // Паровой котёл сзади: бак с манометром, труба
  head.add(part(lathe('turretTank', [[0.001, -0.17], [0.06, -0.16], [0.085, -0.13], [0.09, -0.1], [0.094, -0.095], [0.094, -0.08], [0.088, -0.075], [0.088, 0.075], [0.094, 0.08], [0.094, 0.095], [0.09, 0.1], [0.085, 0.13], [0.06, 0.16], [0.001, 0.17]], 20), COPPER, { ...met, pos: [0, 0.03, -0.29], rot: [0, 0, Math.PI / 2] }));
  head.add(part(tube('turretPipe', [[0.09, 0.1, -0.31], [0.11, 0.19, -0.31], [0.1, 0.25, -0.27], [0.1, 0.36, -0.27]], 0.022, 0.022, 9, 20), IRON, met));
  head.add(part(lathe('turretFunnel', [[0.024, 0], [0.026, 0.02], [0.04, 0.05], [0.043, 0.06], [0.036, 0.06], [0.001, 0.03]], 14), BRASS, { ...met, pos: [0.1, 0.35, -0.27] }));
  // Короб с лентой: патроны дугой идут к затвору
  head.add(part(block(0.13, 0.17, 0.2, 0.012), OAK, { ...wood, pos: [-0.33, -0.07, -0.04] }));
  for (const y of [-0.125, -0.015]) head.add(part(block(0.142, 0.022, 0.212, 0.005), IRON, { ...met, pos: [-0.33, y, -0.04] }));
  if (fine()) for (let i = 0; i < 8; i++) {
    const t = i / 7, a = Math.PI * (1 - t);
    const p: V3 = [-0.265 + Math.cos(a) * 0.065, 0.03 + Math.sin(a) * 0.075, -0.01];
    head.add(part(lathe('turretShellR', [[0.001, -0.05], [0.014, -0.05], [0.014, 0.02], [0.011, 0.028], [0.001, 0.052]], 8), 0xd8b05a, { ...met, pos: p, rot: [Math.PI / 2, 0, 0] }));
  }
  // Шестерня подачи справа, вентиль на баке
  const gear = joint(head, 0.285, 0, -0.03);
  gear.add(part(lathe('turretGear', [[0.02, -0.018], [0.05, -0.018], [0.055, -0.01], [0.09, -0.01], [0.095, -0.02], [0.118, -0.02], [0.118, 0.02], [0.095, 0.02], [0.09, 0.01], [0.055, 0.01], [0.05, 0.026], [0.02, 0.03], [0.001, 0.03]], 24), STEEL, { ...met, rot: [0, 0, -Math.PI / 2] }));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    gear.add(part(G.box(0.036, 0.034, 0.028), STEEL, { ...met, pos: [0, Math.cos(a) * 0.13, Math.sin(a) * 0.13], rot: [a, 0, 0] }));
  }
  if (fine()) for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    gear.add(part(G.cyl(0.013, 0.013, 0.03, 8), BRASS, { ...met, pos: [0.004, Math.cos(a) * 0.072, Math.sin(a) * 0.072], rot: [0, 0, Math.PI / 2] }));
  }
  const valve = joint(head, -0.1, 0.03, -0.39);
  valve.add(part(G.torus(0.042, 0.009, Math.PI * 2, 8, 20), 0xa8322a, { rough: 0.5, outline: false }));
  for (let i = 0; i < 3; i++) valve.add(part(G.cyl(0.006, 0.006, 0.08, 6), 0xa8322a, { rot: [0, 0, (i / 3) * Math.PI], outline: false }));
  return { stand, head, barrels, gear, valve };
}
