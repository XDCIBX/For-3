import * as THREE from 'three';
import { cached, sheet } from './bodywork';
import { DETAIL } from './detail';
import { fine } from './details';
import { hoodGeo, hoodRim, type HoodSpec } from './face';
import { tube } from './forge';
import { browGeo, clipTris, lockBundle, type LockSpec } from './garments';
import { Sculpture, beastEye, both, fbm3, noise3, sculpt, sculptAhead, type Clay, type V3 } from './sculpt';
import { clothTex, hairTex, thatchTex } from './textures';
import { G, part } from './toon';

/**
 * Простой люд и пехота: четыре лица, вылепленных целиком (веки, нос, губы, уши), волосы и бороды прядями, шляпы и капюшоны из ткани и
 * соломы. Голова — в единицах радиуса 0,4 с центром в нуле, лицом к +z; шлемы `soldiers.ts` рассчитаны на неё.
 */

const ss = THREE.MathUtils.smoothstep;

interface Mug {
  /** Ширина челюсти, подбородок, скулы, нос (длина, толщина, горбинка), возраст, глаза. */
  jaw: number;
  chin: number;
  cheek: number;
  nose: [number, number, number];
  age: number;
  iris: number;
  /** Полнота щёк. */
  puff: number;
}
const MUGS: Mug[] = [
  { jaw: 1, chin: 1, cheek: 1, nose: [1, 1, 0.4], age: 0.25, iris: 0x4a7a9a, puff: 0.5 },
  { jaw: 1.18, chin: 1.1, cheek: 1.05, nose: [0.9, 1.3, 0], age: 0.7, iris: 0x6a4a28, puff: 0.9 },
  { jaw: 0.88, chin: 1.05, cheek: 1.15, nose: [1.25, 0.95, 1], age: 1, iris: 0x5a7a4a, puff: 0.3 },
  { jaw: 0.96, chin: 0.85, cheek: 0.95, nose: [0.8, 0.85, 0], age: 0, iris: 0x4a7a5a, puff: 1 },
];
const EYE: V3 = [0.135, 0.03, 0.272], EYE_R = 0.064;

const clay = (m: Mug): Clay[] => {
  const [nl, nt, hump] = m.nose, W = m.jaw;
  const lid = (y: number, r: number, up: number): Clay[] => [
    { a: [0.066, y, 0.322], b: [0.13, y + up, 0.337], r, k: 0.014 },
    { a: [0.13, y + up, 0.337], b: [0.204, y - 0.004, 0.294], r, r2: r * 0.8, k: 0.014 },
  ];
  return both([
    { a: [0, 0.1, -0.045], s: [0.338, 0.345, 0.385] },
    { a: [0, -0.1, 0.06], s: [0.282 * W, 0.3, 0.282], k: 0.1 },
    { a: [0.15 * W, -0.24, 0.05], b: [0.06, -0.36, 0.2], r: 0.105, r2: 0.085, k: 0.08 },
    { a: [0.028, -0.372, 0.245 + 0.012 * m.chin], r: 0.062 * m.chin, k: 0.06 },
    { a: [0.205, -0.045, 0.21], s: [0.088, 0.062 * m.cheek, 0.08], k: 0.07 },
    { a: [0.155, -0.15, 0.17], s: [0.095, 0.115, 0.095 + 0.02 * m.puff], k: 0.09 },
    { a: [0.04, 0.115, 0.322], b: [0.2, 0.118, 0.262], r: 0.044, k: 0.05 },
    // Глазница, веки и мешки под глазами у пожилых
    { a: [0.137, 0.03, 0.372], s: [0.086, 0.056, 0.062], k: 0.035, cut: true },
    ...lid(0.063, 0.018, 0.026),
    ...lid(-0.002, 0.014, -0.014),
    ...(m.age > 0.5 ? [{ a: [0.09, -0.022, 0.325], b: [0.18, -0.02, 0.3], r: 0.014, k: 0.022 } as Clay] : []),
    // Нос: спинка с горбинкой, кончик, крылья, ноздри
    { a: [0, 0.1, 0.315], b: [0, -0.05 * nl, 0.372 + 0.03 * nl], r: 0.034, r2: 0.036 * nt, k: 0.045 },
    { a: [0, 0.03, 0.36 + 0.014 * hump], r: 0.03, k: 0.03 },
    { a: [0, -0.068 * nl, 0.392 + 0.022 * nl], r: 0.044 * nt, k: 0.03 },
    { a: [0.044 * nt, -0.078 * nl, 0.365], s: [0.028, 0.025, 0.034], k: 0.02 },
    { a: [0.026 * nt, -0.108 * nl, 0.392], s: [0.012, 0.012, 0.016], k: 0.012, cut: true, col: 0x5a2a20 },
    // Губы и рот, носогубная складка
    { a: [0, -0.2, 0.255], s: [0.155, 0.08, 0.086], k: 0.06 },
    { a: [0.014, -0.177, 0.33], b: [0.092, -0.187, 0.304], r: 0.021, r2: 0.01, k: 0.018, col: 0xb05848 },
    { a: [0, -0.221, 0.325], b: [0.078, -0.21, 0.304], r: 0.025, r2: 0.011, k: 0.02, col: 0xb86454 },
    { a: [0, -0.199, 0.362], b: [0.106, -0.192, 0.308], r: 0.0075, k: 0.01, cut: true, col: 0x4a1c16 },
    ...(m.age > 0.3 ? [{ a: [0.07, -0.07, 0.362], b: [0.118, -0.18, 0.3], r: 0.005 * m.age, k: 0.022, cut: true } as Clay] : []),
    // Ухо
    { a: [0.338, 0.0, -0.045], s: [0.03, 0.086, 0.056], rot: [-0.15, 0.35, 0.12], k: 0.02 },
    { a: [0.372, 0.008, -0.03], s: [0.018, 0.052, 0.03], rot: [-0.15, 0.35, 0.12], k: 0.014, cut: true, col: 0xb06a54 },
    { a: [0.33, -0.075, -0.03], r: 0.022, k: 0.018 },
    // Шея
    { a: [0, -0.3, -0.05], b: [0, -0.62, -0.05], r: 0.165, r2: 0.17, k: 0.07 },
  ]);
};
const fields = new Map<number, Sculpture>();
const field = (i: number) => {
  let f = fields.get(i);
  if (!f) fields.set(i, (f = new Sculpture(clay(MUGS[i]))));
  return f;
};

/** Какое лицо, цвет волос и растительность у человека с «зерном» v ∈ 0…1. */
export interface FolkLook {
  v: number;
  skin: number;
  hair: number;
  /** Голова закрыта капюшоном или шлемом: ни темени, ни волос. */
  covered?: boolean;
  /** Борода: 0 — нет, 1 — короткая, 2 — окладистая; усы. */
  beard?: 0 | 1 | 2;
  whisker?: boolean;
  /** Женское лицо: мягкие черты, без щетины. */
  woman?: boolean;
}

/** Четыре лица — заранее, порциями между кадрами (сцены, где есть люди, зовут это при сборке). */
export function* forgeFolk(): Generator<void> {
  for (let i = 0; i < MUGS.length; i++) yield* sculptAhead(() => void folkHead({ v: (i + 0.5) / 113, skin: 0xffffff, hair: 0xffffff }));
}

export function folkHead(o: FolkLook): THREE.Group {
  const g = new THREE.Group();
  const id = o.woman ? 3 : Math.floor(o.v * 113) % MUGS.length, m = MUGS[id];
  const tone = new THREE.Color(), RED = new THREE.Color(0xf0a894), SHADE = new THREE.Color(0xc8a08c);
  let geo = sculpt(`folk${id}`, () => clay(m), {
    cell: 0.0168, col: 0xffffff, uv: 2, ao: 0.4, reach: 0.045,
    bump: (x, y, z) => {
      // Морщины на лбу и у глаз — у тех, кто постарше
      const brow = z > 0.15 && y > 0.16 ? Math.pow(Math.abs(Math.sin(y * 62 + Math.abs(x) * 5)), 6) * 0.004 * m.age * (1 - ss(y, 0.27, 0.33)) : 0;
      return fbm3(x * 9, y * 9, z * 9) * 0.004 * (0.4 + m.age) - brow;
    },
    paint: (c, x, y, z) => {
      const ax = Math.abs(x);
      // Румянец на щеках, носу и ушах, тень под бровями, щетина на челюсти
      const blush = Math.exp(-(((ax - 0.2) / 0.08) ** 2 + ((y + 0.07) / 0.07) ** 2)) * 0.55 * ss(z, 0.1, 0.2) + Math.exp(-((ax / 0.05) ** 2 + ((y + 0.07) / 0.05) ** 2)) * 0.6 * ss(z, 0.33, 0.38);
      tone.copy(c).multiply(RED);
      c.lerp(tone, Math.min(0.8, blush));
      tone.copy(c).multiply(SHADE);
      c.lerp(tone, 0.25 * Math.exp(-(((ax - 0.137) / 0.08) ** 2 + ((y - 0.03) / 0.055) ** 2)) * ss(z, 0.2, 0.28));
      c.multiplyScalar(1 + noise3(x * 30, y * 30, z * 30) * 0.05);
      const jaw = ss(-y, 0.1, 0.2) * ss(z, -0.08, 0.1) * (1 - ss(-y, 0.42, 0.5));
      if (id !== 3) c.multiplyScalar(1 - 0.13 * jaw * (0.7 + 0.5 * noise3(x * 70, y * 70, z * 70)));
    },
  });
  if (o.covered) {
    geo = clipTris(`folkFace${id}|${DETAIL.level}`, geo, (_x, y, z) => z > -0.02 && y < 0.34 && y > -0.52);
    geo.userData.tinted = true;
  }
  const face = part(geo, o.skin, { rough: 0.62, outline: false });
  g.add(face);
  for (const s of [-1, 1]) {
    g.add(part(beastEye(EYE_R, m.iris, m.iris, { slit: false, white: 0xf0e8dc, pupil: 0.42 }), 0xffffff, { rough: 0.08, pos: [s * EYE[0], EYE[1], EYE[2]], rot: [0.02, s * 0.12, 0], outline: false }));
    g.add(part(browGeo(0.15, o.woman ? 0.016 : 0.024 + 0.006 * m.age, o.woman ? 0.032 : 0.022, 0.16, s), o.hair, { pos: [s * 0.055, 0.107, 0.358], outline: false }));
  }
  const O = { map: hairTex(), rough: 0.7, outline: false } as const;
  const lv = DETAIL.level;
  if (!o.covered) g.add(part(lockBundle(`folkHair${id}|${lv}`, hairLocks(id)), o.hair, O));
  if (o.beard) g.add(part(lockBundle(`folkBeard${id}|${o.beard}|${lv}`, beardLocks(id, o.beard === 2 ? 0.27 : 0.13)), o.hair, O));
  if (o.whisker || o.beard) g.add(part(lockBundle(`folkMoust${id}|${lv}`, [-1, 1].flatMap((s) => [0, 1].map((k): LockSpec => ({
    pts: ([[0.006, -0.132, 0.012], [0.05, -0.146 - k * 0.012, 0.016], [0.105, -0.182 - k * 0.02, 0.014], [0.14, -0.236 - k * 0.015, 0.006]] as V3[]).map(([x, y, off]): V3 => [s * x, y, field(id).hit(0, y, 0, s * x / 0.36, 0, Math.sqrt(1 - (x / 0.36) ** 2), 0.6) * Math.sqrt(1 - (x / 0.36) ** 2) + off]),
    facing: [s * 0.2, 0.2, 1], w: 0.05, thick: 0.8,
  })))), o.hair, O));
  return g;
}

const specs = new Map<string, LockSpec[]>();
const once = (key: string, make: () => LockSpec[]): LockSpec[] => {
  const K = `${key}|${DETAIL.level}`;
  let v = specs.get(K);
  if (!v) specs.set(K, (v = make()));
  return v;
};

/** Волосы до затылка: пряди от макушки вниз по черепу, чёлка на лбу. */
const hairLocks = (id: number): LockSpec[] => once(`hair${id}`, () => {
  const S = field(id), out: LockSpec[] = [];
  const n = [0, 11, 18, 24][DETAIL.level];
  for (const layer of [0, 1]) for (let i = 0; i < n; i++) {
    const a = ((i + layer * 0.5) / n) * Math.PI * 2, f = Math.cos(a);
    // Спереди — короткая чёлка, сзади — до шеи
    const low = f > 0.35 ? 0.2 - 0.02 * Math.sin(i * 2.7) : f > -0.1 ? 0.0 : -0.16 - 0.07 * Math.sin(i * 1.7) * 0.7;
    const y0 = layer ? 0.34 : 0.43, r0 = layer ? 0.2 : 0.04;
    const pts: V3[] = [];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4, y = y0 + (low - y0) * t ** 1.4;
      const aa = a + (id % 2 ? 0.3 : -0.22) * t;
      const R = k === 0 ? r0 : S.hit(0, Math.min(y, 0.38), -0.04, Math.sin(aa), 0, Math.cos(aa), 0.6);
      const q = S.out([Math.sin(aa) * R, k === 0 ? y0 + 0.02 : y, -0.04 + Math.cos(aa) * R], 0.026 + 0.014 * Math.sin(t * Math.PI) - 0.008 * layer);
      pts.push(q);
    }
    out.push({ pts, facing: [Math.sin(a), 0.5, Math.cos(a)], w: 0.115, thick: 0.45 });
  }
  return out;
});

/** Борода прядями от висков к подбородку. */
const beardLocks = (id: number, len: number): LockSpec[] => once(`beard${id}|${len}`, () => {
  const S = field(id), out: LockSpec[] = [];
  const n = [0, 9, 15, 19][DETAIL.level];
  for (const layer of [0, 1]) for (let i = 0; i < n; i++) {
    const u = ((i + 0.5 * layer) / (n - 1)) * 2 - 1, a = u * 1.35;
    const y0 = (layer ? -0.27 : -0.31) + 0.27 * Math.abs(u) ** 1.7, L = len * (1 - 0.55 * u * u) * (layer ? 0.75 : 1);
    const pts: V3[] = [0, 0.35, 0.7, 1].map((t): V3 => {
      const y = y0 - L * t, aa = a * (1 - 0.35 * t);
      const R = S.hit(0, Math.max(y, -0.4), 0, Math.sin(aa), 0, Math.cos(aa), 0.6);
      return S.out([Math.sin(aa) * R, y, Math.cos(aa) * R + 0.03 * t], 0.012 + 0.02 * Math.sin(t * 2.4));
    });
    out.push({ pts, facing: [Math.sin(a), -0.1, Math.cos(a)], w: 0.095, thick: 0.6 });
  }
  return out;
});

/** Шляпа: тулья с заломом и поля волной; straw — соломенная. */
export function brimHat(o: { r: number; crown: number; h: number; straw?: boolean; wave?: number; pinch?: number }): THREE.BufferGeometry {
  const { r, crown, h, wave = 0.05, pinch = 0.06 } = o;
  const prof: [number, number][] = [[r * 0.995, -0.03], [r, 0], [r * 0.9, 0.012], [crown * 1.12, 0.02], [crown, 0.05], [crown * 0.97, h * 0.5], [crown * 0.88, h * 0.85], [crown * 0.66, h * 0.99], [crown * 0.3, h * 0.96], [0.001, h * 0.92]];
  return sheet(`brim|${r}|${crown}|${h}|${wave}|${pinch}|${DETAIL.level}`, fine() ? 44 : 18, prof.length - 1, (u, q) => {
    const [R, y] = prof[Math.round((1 - q) * (prof.length - 1))], a = u * Math.PI * 2;
    const out = ss(R, crown * 1.05, r), top = ss(y, h * 0.4, h);
    const x = Math.sin(a) * R * (1 - pinch * 2.2 * top * Math.abs(Math.sin(a))), z = Math.cos(a) * R * (1 + 0.05 * top);
    return [x, y + out * (wave * Math.cos(a * 2 + 0.4) - wave * 0.6 + 0.02 * Math.sin(a * 5)) - top * pinch * Math.exp(-((x / 0.09) ** 2)), z];
  }, [7, 3], true);
}
/** Низ полей — та же форма чуть ниже, изнанкой к лицу. */
export function hat(o: { r: number; crown: number; h: number; wave?: number; pinch?: number }, color: number, band: number, straw = false): THREE.Group {
  const g = new THREE.Group();
  const M = { map: straw ? thatchTex() : clothTex(), side: THREE.DoubleSide, rough: 0.92, outline: false } as const;
  g.add(part(brimHat(o), color, M));
  g.add(part(sheet(`hatband|${o.crown}|${DETAIL.level}`, 24, 1, (u, q) => {
    const a = u * Math.PI * 2, R = o.crown * (1.03 - 0.02 * (1 - q)) + 0.006;
    return [Math.sin(a) * R, 0.125 - 0.075 * q, Math.cos(a) * R];
  }, [6, 0.4], true), band, { map: clothTex(), side: THREE.DoubleSide, outline: false }));
  if (straw && fine()) for (let i = 0; i < 11; i++) {
    // Торчащие соломинки по краю
    const a = i * 2.399, R = o.r * 0.97;
    g.add(part(G.cyl(0.006, 0.004, 0.12, 3), color, { pos: [Math.sin(a) * R, (o.wave ?? 0.05) * (Math.cos(a * 2 + 0.4) - 0.6), Math.cos(a) * R], rot: [Math.PI / 2 - 0.2, a + 0.5 * Math.sin(i * 3), 0, ], outline: false }));
  }
  return g;
}

/** Платок, завязанный под подбородком: ткань по голове, складки к узлу, хвостики. */
export function kerchief(color: number): THREE.Group {
  const g = new THREE.Group();
  const spec: HoodSpec = { r: [0.41, 0.45, 0.46], w: 0.3, top: 0.255, bot: 0.4, peak: 0.0, folds: 0.03, back: 0.05 };
  g.add(part(hoodGeo('kerchief', spec), color, { map: clothTex(), rough: 0.9, side: THREE.DoubleSide, outline: false }));
  g.add(part(tube('kerchiefRim', hoodRim(spec), 0.014, 0.014, 6, 48), color, { map: clothTex(), outline: false }));
  g.add(part(lockBundle('kerchiefEnds', [-1, 1].map((s): LockSpec => ({ pts: [[0, -0.42, 0.3], [s * 0.05, -0.47, 0.345], [s * 0.1, -0.56, 0.36], [s * 0.13, -0.66, 0.345]], facing: [0, 0.3, 1], w: 0.11, thick: 0.35 }))), color, { map: clothTex(), outline: false }));
  g.add(part(G.sphere(0.045, 10, 8), color, { pos: [0, -0.425, 0.315], scale: [1.2, 0.9, 0.8], map: clothTex(), outline: false }));
  return g;
}

/** Капюшон лучника с длинным хвостом-шлыком. */
export function archerHood(color: number): THREE.Group {
  const g = new THREE.Group();
  const spec: HoodSpec = { r: [0.445, 0.5, 0.48], w: 0.31, top: 0.3, bot: 0.45, peak: 0.05, folds: 0.026, back: 0.1 };
  const O = { map: clothTex(), rough: 0.92, outline: false } as const;
  g.add(part(hoodGeo('archerHood', spec), color, { ...O, side: THREE.DoubleSide }));
  g.add(part(tube('archerHoodRim', hoodRim(spec), 0.022, 0.022, 7, 52), color, O));
  g.add(part(tube('liripipe2', [[0, 0.18, -0.44], [0.02, 0.16, -0.6], [0.05, -0.1, -0.7], [0.03, -0.45, -0.66], [0.06, -0.8, -0.6]], 0.13, 0.03, 9, 20), color, O));
  return g;
}

/** Перо на шляпе: стержень и опахало. */
export function hatFeather(color: number): THREE.Mesh {
  return part(cached(`hatFeather|${DETAIL.level}`, () => lockBundle(`hatFeather|${DETAIL.level}`, [0, 1, 2].map((i): LockSpec => ({ pts: [[0, 0, 0], [0.03 * (i - 1), 0.18, -0.08], [0.05 * (i - 1), 0.36, -0.26], [0.04 * (i - 1), 0.4 - 0.04 * i, -0.5 - 0.04 * i]], facing: [i - 1, 1, 0.3], w: 0.13, thick: 0.35 })))), color, { map: hairTex(), outline: false });
}
