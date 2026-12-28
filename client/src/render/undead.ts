/**
 * Лепка скелета-лучника и слизня: череп с подвижной челюстью, грудная клетка с настоящими рёбрами, парные кости предплечья
 * и голени, кисти и стопы по косточкам, пробитый ржавый шлем; студень с ядром и тем, что он успел проглотить.
 * Координаты — в осях кости, к которой деталь крепится (biped в mobs.ts); лицо смотрит на +z.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fine } from './details';
import { both, chips, fbm3, horn, noise3, sculpt, type Clay, type V3 } from './sculpt';
import { sheet } from './bodywork';
import { metalTex, rockTex } from './textures';
import { natural, part } from './toon';

const ss = THREE.MathUtils.smoothstep;
const PALE = natural(new THREE.Color(0xdccfa8)), STAIN = natural(new THREE.Color(0x7a5c38)), PIT = natural(new THREE.Color(0x140d0a)), MOSS = natural(new THREE.Color(0x55622e));
const TOOTH = 0xfff2cc;

/** Старая кость: желтизна пятнами, тонкие трещины, земля в углублениях, местами мох; f — частота рисунка. */
const aged = (f: number, moss = 0.5) => (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number) => {
  const hole = c.r < 0.3, tooth = c.b < 0.95 && c.r > 0.9;
  if (hole) {
    c.copy(PIT);
    return;
  }
  const m = fbm3(x * 5 * f + 2, y * 5 * f, z * 5 * f), v = Math.abs(noise3(x * 13 * f, y * 6 * f, z * 13 * f));
  c.copy(PALE);
  if (tooth) c.multiplyScalar(1.12);
  c.lerp(STAIN, ss(m, -0.05, 0.5) * 0.55 + (1 - ss(v, 0, 0.05)) * 0.35);
  c.lerp(MOSS, ss(noise3(x * 4 * f + 7, y * 4 * f, z * 4 * f), 0.25, 0.55) * ss(n.y, -0.1, 0.8) * moss);
  c.lerp(PIT, (1 - ss(open, 0.15, 0.8)) * 0.8);
};
const cracked = (f: number, d: number) => (x: number, y: number, z: number) =>
  fbm3(x * 9 * f, y * 9 * f, z * 9 * f) * d - (1 - ss(Math.abs(noise3(x * 13 * f, y * 6 * f, z * 13 * f)), 0, 0.05)) * d * 0.55;

const boneMat = { map: undefined as THREE.Texture | undefined, rough: 0.62, outline: false as const };
const bone = (geo: THREE.BufferGeometry, o: Parameters<typeof part>[2] = {}) => part(geo, 0xffffff, { ...boneMat, map: fine() ? rockTex() : undefined, ...o });

/** Капсулы вдоль ломаной. */
const chain = (pts: V3[], r0: number, r1: number, k: number): Clay[] =>
  pts.slice(1).map((p, i) => ({ a: pts[i], b: p, r: r0 + ((r1 - r0) * i) / (pts.length - 1), r2: r0 + ((r1 - r0) * (i + 1)) / (pts.length - 1), k }));

/** Ряд зубов дугой: y — корень, h — длина (вниз отрицательная). */
const teeth = (y: number, h: number, z: number, gap: number): Clay[] =>
  [0.013, 0.038, 0.062, 0.083].filter((_, i) => i !== gap).map((x, i) => ({ a: [x, y, z - x * x * 9] as V3, b: [x * 0.98, y + h * (i === 2 ? 1.15 : 1), z + 0.004 - x * x * 9] as V3, r: 0.0118, r2: 0.0085, k: 0.004, col: TOOTH }));

/** Череп (ширина ≈ 0,4) и нижняя челюсть; челюсть — отдельная кость: клацает. */
export function skull(jawed = true): { head: THREE.Group; jaw: THREE.Group } {
  const head = new THREE.Group();
  head.add(bone(sculpt('undead|skull', () => both([
    { a: [0, 0.075, -0.045], s: [0.198, 0.19, 0.232] },
    { a: [0, 0.1, 0.095], s: [0.152, 0.115, 0.1], k: 0.06 },
    { a: [0, -0.03, -0.17], s: [0.12, 0.1, 0.09], k: 0.06 },
    { a: [0.205, 0.035, 0.075], r: 0.05, k: 0.045, cut: true },
    // Надбровья, скула и скуловая дуга
    { a: [0.025, 0.045, 0.192], b: [0.15, 0.058, 0.13], r: 0.024, r2: 0.022, k: 0.022 },
    { a: [0.15, 0.058, 0.13], b: [0.172, -0.045, 0.088], r: 0.021, r2: 0.02, k: 0.018 },
    { a: [0.07, -0.082, 0.172], b: [0.168, -0.055, 0.092], r: 0.027, r2: 0.022, k: 0.022 },
    { a: [0.168, -0.055, 0.092], b: [0.186, -0.045, -0.045], r: 0.019, r2: 0.016, k: 0.012 },
    // Верхняя челюсть и носовая кость
    { a: [0, -0.105, 0.125], s: [0.088, 0.066, 0.085], k: 0.03 },
    { a: [0, 0.015, 0.2], b: [0, -0.022, 0.222], r: 0.017, r2: 0.012, k: 0.014 },
    // Глазницы, носовая впадина, пустота снизу
    { a: [0.082, -0.008, 0.185], s: [0.057, 0.05, 0.085], rot: [0, 0.25, -0.22], k: 0.014, cut: true, col: 0x000000 },
    { a: [0.012, -0.058, 0.215], b: [0.018, -0.085, 0.205], r: 0.017, r2: 0.014, k: 0.008, cut: true, col: 0x000000 },
    { a: [0, -0.18, 0.0], s: [0.1, 0.085, 0.11], k: 0.03, cut: true, col: 0x000000 },
    // Пролом в темени и щербина на брови
    ...teeth(-0.152, -0.036, 0.212, 2),
  ]), { cell: 0.0155, col: 0xffffff, uv: 2.4, ao: 0.75, reach: 0.045, bump: cracked(1, 0.006), paint: aged(1) })));
  const jaw = new THREE.Group();
  if (jawed) {
    const P: V3 = [0, -0.055, -0.03];
    jaw.position.set(...P);
    jaw.add(bone(sculpt('undead|jaw', () => both([
      { a: [0.158, -0.055, -0.03], b: [0.146, -0.19, 0.005], r: 0.022, r2: 0.026 },
      { a: [0.146, -0.19, 0.005], b: [0.062, -0.232, 0.158], r: 0.026, r2: 0.029, k: 0.02 },
      { a: [0.062, -0.232, 0.158], b: [0, -0.238, 0.178], r: 0.03, r2: 0.034, k: 0.02 },
      { a: [0.024, -0.252, 0.192], r: 0.022, k: 0.02 },
      ...teeth(-0.214, 0.03, 0.198, 1),
    ]), { cell: 0.0155, col: 0xffffff, uv: 2.4, ao: 0.7, reach: 0.04, bump: cracked(1, 0.005), paint: aged(1, 0.3) }), { pos: [-P[0], -P[1], -P[2]] }));
    jaw.userData.anim = true;
    head.add(jaw);
  }
  return { head, jaw };
}

const sparks = new Map<string, THREE.BufferGeometry>();
const sparkMat = new THREE.MeshBasicMaterial({ vertexColors: true });

/** Светящиеся шарики одной отрисовкой: [место, радиус, цвет, растяжение, крен]. */
function lights(key: string, list: [V3, number, number, V3?, number?][]): THREE.Mesh {
  let g = sparks.get(key);
  if (!g) {
    g = mergeGeometries(list.map(([p, r, col, k = [1, 1, 1], z = 0]) => {
      const q = new THREE.SphereGeometry(r, 12, 8).scale(...k).rotateZ(z).translate(...p);
      const c = new THREE.Color(col), n = q.attributes.position.count;
      q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => c.toArray()).flat(), 3));
      return q;
    }))!;
    sparks.set(key, g);
  }
  return new THREE.Mesh(g, sparkMat);
}

/** Огоньки в глазницах черепа: ядро и ореол. */
export const eyeLights = (key: string, core: number, halo: number) => {
  // Уголёк в глазнице: раскалённая середина, к краю гаснет до тёмного
  const K = `undead|ember|${key}`;
  let g = emberCache.get(K);
  if (!g) {
    const A = new THREE.Color(core), B = new THREE.Color(halo);
    g = mergeGeometries([-1, 1].map((s) => {
      const e = new THREE.SphereGeometry(0.035, 16, 12).rotateX(Math.PI / 2), p = e.attributes.position, c: number[] = [], q = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const t = Math.acos(Math.max(-1, Math.min(1, p.getZ(i) / 0.035))) / 1.5;
        q.copy(A).lerp(B, ss(t, 0.12, 0.45)).multiplyScalar(1 - 0.93 * ss(t, 0.35, 0.95));
        c.push(q.r, q.g, q.b);
      }
      e.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return e.translate(s * 0.082, -0.006, 0.13);
    }))!;
    emberCache.set(K, g);
  }
  return new THREE.Mesh(g, emberMat);
};
const emberCache = new Map<string, THREE.BufferGeometry>();
const emberMat = new THREE.MeshBasicMaterial({ vertexColors: true });

/** Позвоночник, рёбра, грудина, ключицы, лопатки и таз. cy — высота плечевого сустава, sx — вынос плеча. */
export function boneTorso(cy: number, sx: number): THREE.Mesh {
  return bone(sculpt(`undead|torso|${cy.toFixed(3)}|${sx.toFixed(3)}`, () => {
    const c: Clay[] = [];
    // Позвонки: поясница крупнее, у каждого остистый отросток назад
    const n = 13, top = cy + 0.155;
    const spine = (t: number): V3 => [0, 0.015 + (top - 0.015) * t, -0.055 - Math.sin(t * Math.PI * 1.15) * 0.028 + t * 0.035];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), [, y, z] = spine(t), w = 1.15 - t * 0.35;
      c.push({ a: [0, y, z], s: [0.03 * w, 0.0165, 0.027 * w], k: 0.004 });
      c.push({ a: [0, y - 0.002, z - 0.02], b: [0, y - 0.017, z - 0.052 * w], r: 0.0085, r2: 0.006, k: 0.008 });
      if (i > 0 && i < 5) c.push(...both([{ a: [0.02, y, z - 0.004], b: [0.052, y + 0.004, z - 0.012], r: 0.007, r2: 0.005, k: 0.006 }]));
    }
    // Рёбра: от позвонка назад и вбок, дугой вперёд-вниз к грудине; два нижних — свободные
    const W = [0.082, 0.112, 0.13, 0.138, 0.138, 0.128, 0.112], D = [0.07, 0.1, 0.118, 0.125, 0.122];
    for (let i = 0; i < 7; i++) {
      const y = cy + 0.018 - i * 0.04, w = W[i], free = i > 4;
      const d = free ? 0.02 : D[i];
      const drop = 0.03 + i * 0.006;
      const pts: V3[] = [[0.018, y, -0.075], [w * 0.62, y + 0.006, -0.088], [w * 0.97, y - drop * 0.35, -0.042], [w, y - drop * 0.75, 0.022], ...(free ? [[w * 0.9, y - drop * 1.05, 0.07] as V3] : [[w * 0.76, y - drop * 1.1, d * 0.78] as V3, [w * 0.4, y - drop * 1.05, d + 0.008] as V3, [0.012, y - drop * 0.55, d + 0.006] as V3])];
      // Одно ребро слева обломано
      const all = chain(pts, 0.0115, free ? 0.0075 : 0.0105, 0.006);
      c.push(...all, ...all.slice(0, i === 3 ? 4 : 99).map((q) => ({ ...q, a: [-q.a[0], q.a[1], q.a[2]] as V3, b: [-q.b![0], q.b![1], q.b![2]] as V3 })));
    }
    c.push({ a: [0, cy + 0.005, 0.077], b: [0, cy - 0.055, 0.112], r: 0.021, r2: 0.017, k: 0.012 });
    c.push({ a: [0, cy - 0.055, 0.112], b: [0, cy - 0.165, 0.132], r: 0.016, r2: 0.01, k: 0.01 });
    c.push(...both([
      // Ключица, лопатка с остью, плечевой отросток
      { a: [0.018, cy + 0.016, 0.083], b: [0.095, cy + 0.036, 0.066], r: 0.0125, r2: 0.0105, k: 0.01 },
      { a: [0.095, cy + 0.036, 0.066], b: [sx * 0.93, cy + 0.03, 0.004], r: 0.0105, r2: 0.0135, k: 0.01 },
      { a: [0.102, cy - 0.052, -0.106], s: [0.048, 0.072, 0.011], rot: [0.12, 0.38, 0.16], k: 0.01 },
      { a: [0.058, cy - 0.012, -0.118], b: [sx * 0.95, cy + 0.03, -0.022], r: 0.0095, r2: 0.014, k: 0.01 },
      { a: [sx * 0.9, cy + 0.004, -0.014], r: 0.024, k: 0.014 },
      // Таз: подвздошные крылья, вертлужные ямки, лобковая дуга
      { a: [0.075, 0.038, -0.028], s: [0.06, 0.054, 0.0155], rot: [0.35, 0.75, -0.55], k: 0.014 },
      { a: [0.03, 0.058, -0.066], b: [0.125, 0.076, 0.008], r: 0.0135, r2: 0.0125, k: 0.012 },
      { a: [0.092, -0.008, 0.004], r: 0.032, k: 0.018 },
      { a: [0.082, -0.02, 0.02], b: [0.012, -0.038, 0.056], r: 0.0145, r2: 0.0135, k: 0.012 },
      { a: [0.082, -0.03, -0.004], b: [0.05, -0.078, 0.006], r: 0.0145, r2: 0.0125, k: 0.012 },
      { a: [0.05, -0.078, 0.006], b: [0.012, -0.044, 0.052], r: 0.0115, r2: 0.011, k: 0.01 },
    ]));
    // Крестец и копчик
    c.push({ a: [0, 0.03, -0.064], b: [0, -0.045, -0.072], r: 0.034, r2: 0.013, k: 0.016 }, { a: [0, -0.045, -0.072], b: [0, -0.075, -0.054], r: 0.011, r2: 0.006, k: 0.01 });
    return c;
  }, { cell: 0.0128, col: 0xffffff, uv: 3, ao: 0.55, reach: 0.03, bump: cracked(1.6, 0.0022), paint: aged(1.4, 0.7) }));
}

/** Длинная кость: головка сверху, мыщелки снизу. */
const longBone = (key: string, len: number, r: number, head: V3 | null, w: number) =>
  sculpt(`undead|long|${key}`, () => {
    const c: Clay[] = [
      { a: [0, -r, 0], b: [0, -len * 0.5, r * 0.18], r: r * 0.98, r2: r * 0.78 },
      { a: [0, -len * 0.5, r * 0.18], b: [0, -len + r * 0.9, 0], r: r * 0.78, r2: r * 0.95, k: r },
      { a: [-w, -len + r * 0.35, 0], b: [w, -len + r * 0.35, 0], r: r * 0.86, k: r * 0.7 },
      { a: [0, -len + r * 0.2, r * 1.05], r: r * 0.62, k: r * 0.4, cut: true },
    ];
    if (head) c.push({ a: [0, -r * 0.5, 0], b: head, r: r * 0.8, r2: r * 0.8, k: r * 0.6 }, { a: head, r: r * 1.35, k: r * 0.4 }, { a: [-Math.sign(head[0]) * r * 0.9, -r * 0.4, 0], r: r * 0.95, k: r * 0.7 });
    else c.push({ a: [0, 0, 0], r: r * 1.45, k: r * 0.6 });
    return c;
  }, { cell: 0.0135, col: 0xffffff, uv: 3, ao: 0.4, reach: 0.02, bump: cracked(2, 0.0018), paint: aged(1.6, 0.4) });

/** Плечевая кость. */
export const upperArm = (len: number, r: number) => bone(longBone(`arm|${len}|${r}`, len, r, null, r * 1.0));
/** Бедро: головка повёрнута внутрь, к тазу (s — сторона). */
export const femur = (len: number, r: number, s: number) => bone(longBone(`leg|${s}|${len}|${r}`, len, r, [-s * r * 1.5, r * 0.45, 0], r * 0.95));

/** Предплечье: локтевая и лучевая кости, запястье и кисть с пальцами (сгибаются к −z, как у handShape). */
export const forearm = (len: number, r: number, s: number, hand: number) =>
  bone(sculpt(`undead|fore|${s}|${len}|${r}|${hand}`, () => {
    const h = hand, y = -len;
    const c: Clay[] = [
      { a: [r * 0.55, r * 0.9, -r * 0.7], b: [r * 0.75, -len * 0.45, -r * 0.35], r: r * 0.72, r2: r * 0.46 },
      { a: [r * 0.75, -len * 0.45, -r * 0.35], b: [r * 0.55, y + r * 0.6, 0], r: r * 0.46, r2: r * 0.42, k: r * 0.3 },
      { a: [-r * 0.55, -r * 0.2, r * 0.1], b: [-r * 1.05, -len * 0.5, r * 0.35], r: r * 0.6, r2: r * 0.44, k: r * 0.2 },
      { a: [-r * 1.05, -len * 0.5, r * 0.35], b: [-r * 0.55, y + r * 0.6, 0], r: r * 0.44, r2: r * 0.66, k: r * 0.3 },
    ];
    // Косточки запястья
    for (let i = 0; i < 5; i++) c.push({ a: [(i % 3 - 1) * 0.02 * h, y - (0.004 + (i > 2 ? 0.02 : 0)) * h, 0.004 * h], r: 0.0125 * h, k: 0.003 * h });
    // Пясть и по две фаланги
    for (let i = 0; i < 4; i++) {
      const x = (-0.036 + i * 0.024) * h * (s < 0 ? -1 : 1), l = [0.042, 0.05, 0.047, 0.036][i] * h, b1 = 0.45 + i * 0.05, b2 = 1.15 + i * 0.05;
      const k0: V3 = [x, y - 0.088 * h, 0.006 * h];
      const k1: V3 = [x * 1.05, k0[1] - Math.cos(b1) * l, k0[2] - Math.sin(b1) * l];
      const k2: V3 = [x * 1.0, k1[1] - Math.cos(b2) * l * 0.85, k1[2] - Math.sin(b2) * l * 0.85];
      c.push({ a: [x * 0.55, y - 0.026 * h, 0.004 * h], b: k0, r: 0.0085 * h, r2: 0.0098 * h, k: 0.003 * h });
      c.push({ a: k0, r: 0.0125 * h, k: 0.004 * h }, { a: k0, b: k1, r: 0.0088 * h, r2: 0.008 * h, k: 0.003 * h });
      c.push({ a: k1, r: 0.0108 * h, k: 0.003 * h }, { a: k1, b: k2, r: 0.0078 * h, r2: 0.0045 * h, k: 0.003 * h });
    }
    const tx = 0.03 * h * (s < 0 ? -1 : 1);
    c.push({ a: [tx * 0.6, y - 0.02 * h, 0.002 * h], b: [tx * 1.75, y - 0.058 * h, -0.018 * h], r: 0.0105 * h, r2: 0.0098 * h, k: 0.004 * h });
    c.push({ a: [tx * 1.75, y - 0.058 * h, -0.018 * h], b: [tx * 1.7, y - 0.09 * h, -0.045 * h], r: 0.0098 * h, r2: 0.0055 * h, k: 0.004 * h });
    return c;
  }, { cell: 0.0092, col: 0xffffff, uv: 3, ao: 0.45, reach: 0.018, bump: cracked(2.2, 0.0012), paint: aged(1.8, 0.3) }));

/** Голень с коленной чашечкой, стопа по косточкам; sole — высота подошвы под лодыжкой. */
export const shinBone = (len: number, r: number, s: number, sole: number) =>
  bone(sculpt(`undead|shin|${s}|${len}|${r}`, () => {
    const y = -len, g = y - sole;
    const c: Clay[] = [
      { a: [0, r * 0.1, r * 1.35], s: [r * 0.78, r * 0.92, r * 0.5], k: r * 0.1 },
      { a: [-r * 0.6, -r * 0.55, 0], b: [r * 0.6, -r * 0.55, 0], r: r * 0.82, k: r * 0.3 },
      { a: [0, -r * 0.7, r * 0.1], b: [0, -len * 0.55, r * 0.2], r: r * 0.85, r2: r * 0.6, k: r * 0.6 },
      { a: [0, -len * 0.55, r * 0.2], b: [0, y + r * 0.2, 0], r: r * 0.6, r2: r * 0.74, k: r * 0.4 },
      { a: [s * r * 1.05, -r * 0.9, -r * 0.35], b: [s * r * 1.15, -len * 0.5, -r * 0.3], r: r * 0.46, r2: r * 0.32, k: r * 0.2 },
      { a: [s * r * 1.15, -len * 0.5, -r * 0.3], b: [s * r * 0.85, y - r * 0.1, 0], r: r * 0.32, r2: r * 0.5, k: r * 0.2 },
      // Пятка, свод, плюсна
      { a: [0, y - 0.012, -0.004], r: 0.024, k: 0.01 },
      { a: [0, y - 0.018, -0.012], b: [0, g + 0.021, -0.05], r: 0.02, r2: 0.021, k: 0.012 },
      { a: [0, y - 0.018, 0.008], b: [0, g + 0.03, 0.035], r: 0.02, r2: 0.017, k: 0.012 },
    ];
    for (let i = 0; i < 5; i++) {
      const x = s * (i - 2) * 0.0175, z = 0.108 - Math.abs(i - 1) * 0.008, big = i === 0 ? 1.35 : 1;
      c.push({ a: [x * 0.6, g + 0.028, 0.035], b: [x, g + 0.013, z - 0.022], r: 0.0088, r2: 0.0085 * big, k: 0.004 });
      c.push({ a: [x, g + 0.013, z - 0.02], r: 0.0105 * big, k: 0.003 }, { a: [x, g + 0.013, z - 0.02], b: [x * 1.08, g + 0.0085, z + 0.018], r: 0.0082 * big, r2: 0.0055 * big, k: 0.003 });
    }
    return c;
  }, { cell: 0.0118, col: 0xffffff, uv: 3, ao: 0.5, reach: 0.02, floor: -len - sole, weights: (_x, y, z) => { const f = ss(-len + 0.03 - y + Math.abs(z) * 0.4, 0, 0.05); return [[0, 1 - f], [1, f]]; }, bump: cracked(2, 0.0015), paint: aged(1.6, 0.5) }));

const IRON = natural(new THREE.Color(0x8e8a86)), RUST = natural(new THREE.Color(0xa85e30)), RUST2 = natural(new THREE.Color(0x6a3a1e)), EDGE = natural(new THREE.Color(0xc8c2ba)), VERD = natural(new THREE.Color(0x2f6a58));

/** Ржавчина: рыжие потёки сверху вниз, тёмные каверны, светлые потёртости на гранях. */
export const rusty = (f: number, amount = 0.5) => (c: THREE.Color, x: number, y: number, z: number, _n: THREE.Vector3, open: number) => {
  const m = fbm3(x * 6 * f, y * 2.6 * f, z * 6 * f), q = noise3(x * 22 * f, y * 14 * f, z * 22 * f);
  c.copy(IRON).lerp(RUST, ss(m + q * 0.22, 0.32 - amount * 0.7, 0.62 - amount * 0.5)).lerp(RUST2, ss(q, 0.3, 0.7) * 0.6);
  c.lerp(EDGE, ss(open, 1.0, 1.25) * 0.5);
  c.multiplyScalar(0.55 + 0.45 * ss(open, 0.2, 0.9));
};

/** Пробитый железный шлем: купол с гребнем и ободом, наносник, вмятины, пролом слева — череп виден. */
export function rustHelm(): THREE.Mesh {
  return part(sculpt('undead|helm', () => [
    { a: [0, 0.082, -0.04], s: [0.236, 0.222, 0.27] },
    // Обод и гребень
    // Стенка — две ячейки лепки: тоньше купол выходил решетом
    { a: [0, 0.07, -0.04], s: [0.203, 0.192, 0.237], k: 0.004, cut: true },
    { a: [0, -0.24, -0.04], box: [0.4, 0.265, 0.45], r: 0.004, k: 0.004, cut: true },
    ...Array.from({ length: 24 }, (_, i): Clay => {
      const a = (i / 24) * Math.PI * 2, b = ((i + 1) / 24) * Math.PI * 2;
      const p = (t: number): V3 => [Math.sin(t) * 0.232, 0.042 + Math.max(0, Math.cos(t)) * 0.02, -0.04 + Math.cos(t) * 0.265];
      return { a: p(a), b: p(b), r: 0.023, k: 0.006 };
    }),
    ...chain([[0, 0.13, 0.232], [0, 0.245, 0.15], [0, 0.318, 0.0], [0, 0.308, -0.12], [0, 0.21, -0.272], [0, 0.07, -0.318]], 0.021, 0.019, 0.007),
    { a: [0, 0.31, -0.03], b: [0, 0.4, -0.04], r: 0.018, r2: 0.005, k: 0.012 },
    // Наносник
    { a: [0, 0.05, 0.232], b: [0, -0.035, 0.252], r: 0.02, r2: 0.014, k: 0.012 },
    { a: [0, 0.0, 0.276], s: [0.05, 0.09, 0.02], k: 0.006, cut: true },
    // Пролом от топора и щербина в ободе
    { a: [-0.2, 0.3, 0.09], b: [-0.12, 0.16, 0.24], r: 0.026, r2: 0.02, k: 0.004, cut: true },
    { a: [-0.24, 0.17, 0.02], b: [-0.2, 0.2, 0.08], r: 0.03, r2: 0.028, k: 0.004, cut: true },
    { a: [0.235, 0.03, 0.02], r: 0.036, k: 0.004, cut: true },
  ], { cell: 0.0155, col: 0xffffff, uv: 2, ao: 0.55, reach: 0.04, bump: (x, y, z) => fbm3(x * 8, y * 8, z * 8) * 0.009 + chips(x, y, z, 16) * 0.004, paint: rusty(1, 0.42) }), 0xffffff, { map: fine() ? metalTex() : undefined, metal: 0.4, rough: 0.58, outline: false });
}

/** Клочья плаща: накинуты на левое плечо, сзади свисают рваными языками (cy — высота плеч, sx — вынос плеча). */
export const tatters = (cy: number, sx: number) =>
  sheet(`tatters|${cy.toFixed(3)}`, 42, 12, (u, v) => {
    // u — от правой лопатки через спину к левой ключице, v — от ворота вниз
    const a = THREE.MathUtils.lerp(0.62, 1.86, u) * Math.PI;
    const c = u * 7, k = Math.floor(c), f = c - k, h = Math.abs(Math.sin(k * 41.3 + 2) * 913.7) % 1, pk = 0.3 + h * 0.4;
    const tooth = f < pk ? f / pk : (1 - f) / (1 - pk);
    const len = (0.2 + 0.34 * Math.sin(Math.min(1, u * 1.35) * Math.PI) ** 0.7) * (0.55 + 0.35 * h + 0.3 * tooth ** 0.8);
    const t = v * len, over = ss(v, 0, 0.35);
    const wave = Math.sin(a * 9 + 1) * 0.6 + Math.sin(a * 17) * 0.4;
    const r = THREE.MathUtils.lerp(0.075, 0.155 + 0.05 * Math.max(0, -Math.sin(a)), over) + t * 0.16 + wave * 0.016 * v;
    const x = Math.sin(a) * r * (1 + (sx * 5 - 0.4) * Math.max(0, -Math.sin(a)) * 0.6 * over);
    return [x, cy + 0.105 - over * 0.055 - Math.max(0, t - 0.06), Math.cos(a) * r * 0.86 - 0.015];
  }, [3, 1.5], false);

/** Ржавая пластина по кости (наруч, понож): гнутый лист вокруг оси y длиной h, радиус r, раствор — спереди. */
export function rustPlate(key: string, r: number, h: number): THREE.Mesh {
  return part(sculpt(`undead|plate|${key}|${r}|${h}`, () => [
    { a: [0, h * 0.34, 0], b: [0, -h * 0.34, 0], r: r * 1.12, r2: r * 0.94 },
    { a: [0, h, 0], b: [0, -h, 0], r: r * 0.68, r2: r * 0.56, k: 0.003, cut: true },
    { a: [0, 0, -r * 1.25], box: [r * 1.4, h * 1.2, r * 1.0], r: 0.003, k: 0.004, cut: true },
    { a: [0, h * 0.72, 0], box: [r * 2, h * 0.24, r * 2], r: 0.003, k: 0.004, cut: true },
    { a: [0, -h * 0.76, 0], box: [r * 2, h * 0.24, r * 2], r: 0.003, k: 0.004, cut: true },
    { a: [0, h * 0.4, r], b: [0, -h * 0.4, r * 0.9], r: r * 0.16, k: 0.008 },
    { a: [r * 0.9, h * 0.35, r * 0.4], r: r * 0.3, k: 0.004, cut: true },
  ], { cell: 0.013, col: 0xffffff, uv: 3, ao: 0.4, reach: 0.02, bump: (x, y, z) => fbm3(x * 20, y * 20, z * 20) * 0.003, paint: rusty(2.4, 0.5) }), 0xffffff, { map: fine() ? metalTex() : undefined, metal: 0.4, rough: 0.55, outline: false });
}

/** Грудь лича: рёбра, грудина и позвоночник над провалом, где заперта душа (координаты корпуса некроманта). */
export const lichRibs = () =>
  bone(sculpt('undead|lichribs', () => {
    const c: Clay[] = [];
    for (let i = 0; i < 6; i++) {
      const y = 0.95 - i * 0.105, w = [0.2, 0.25, 0.275, 0.28, 0.265, 0.235][i], d = [0.36, 0.4, 0.425, 0.43, 0.42, 0.39][i];
      const pts: V3[] = [[0.03, y - 0.035, d], [w * 0.5, y - 0.055, d - 0.008], [w * 0.92, y - 0.02, d - 0.075], [w * 1.12, y + 0.05, d - 0.19]];
      const all = chain(i === 5 ? pts.slice(1) : pts, 0.021, 0.027, 0.012);
      c.push(...all, ...all.slice(i === 4 ? 1 : 0).map((q) => ({ ...q, a: [-q.a[0], q.a[1], q.a[2]] as V3, b: [-q.b![0], q.b![1], q.b![2]] as V3 })));
    }
    c.push({ a: [0, 0.95, 0.35], b: [0, 0.8, 0.405], r: 0.045, r2: 0.036, k: 0.02 }, { a: [0, 0.8, 0.405], b: [0, 0.46, 0.425], r: 0.034, r2: 0.024, k: 0.02 }, { a: [0, 0.46, 0.425], b: [0, 0.39, 0.41], r: 0.022, r2: 0.01, k: 0.02 });
    c.push(...both([{ a: [0.03, 0.965, 0.355], b: [0.2, 1.0, 0.27], r: 0.026, r2: 0.023, k: 0.02 }]));
    for (let i = 0; i < 6; i++) c.push({ a: [0, 0.3 + i * 0.1, 0.17], s: [0.055, 0.036, 0.045], k: 0.012 });
    return c;
  }, { cell: 0.019, col: 0xffffff, uv: 2, ao: 0.6, reach: 0.06, bump: cracked(0.8, 0.005), paint: aged(0.8, 0.3) }));

/** Череп барана в навершии посоха: вытянутая морда, глазницы, лобный гребень (рога — отдельно). */
export function ramSkull(): THREE.Group {
  const g = new THREE.Group();
  g.add(bone(sculpt('undead|ram', () => both([
    { a: [0, 0.09, -0.03], s: [0.115, 0.1, 0.12] },
    { a: [0, 0.05, 0.08], b: [0, -0.13, 0.19], r: 0.085, r2: 0.058, k: 0.05 },
    { a: [0, -0.13, 0.19], b: [0, -0.22, 0.225], r: 0.056, r2: 0.036, k: 0.04 },
    { a: [0.055, 0.105, 0.07], b: [0.115, 0.05, 0.075], r: 0.024, r2: 0.022, k: 0.02 },
    { a: [0.115, 0.05, 0.075], b: [0.085, -0.03, 0.115], r: 0.021, r2: 0.022, k: 0.018 },
    { a: [0.022, 0.13, 0.075], b: [0.018, -0.02, 0.17], r: 0.022, r2: 0.014, k: 0.02 },
    { a: [0.098, 0.035, 0.095], s: [0.034, 0.036, 0.034], k: 0.012, cut: true, col: 0x000000 },
    { a: [0.02, -0.165, 0.255], b: [0.014, -0.2, 0.258], r: 0.015, r2: 0.01, k: 0.008, cut: true, col: 0x000000 },
    { a: [0.066, -0.07, 0.17], s: [0.012, 0.06, 0.02], rot: [-0.5, 0, 0], k: 0.012, cut: true },
    { a: [0.08, 0.14, -0.02], r: 0.045, k: 0.03 },
    ...[0, 1, 2].map((i): Clay => ({ a: [0.04 - i * 0.003, -0.1 - i * 0.03, 0.135 + i * 0.018], b: [0.041 - i * 0.003, -0.118 - i * 0.03, 0.118 + i * 0.018], r: 0.013, r2: 0.01, k: 0.004, col: TOOTH })),
  ]), { cell: 0.0135, col: 0xffffff, uv: 2.4, ao: 0.7, reach: 0.04, bump: cracked(1.2, 0.004), paint: aged(1.2, 0.3) })));
  return g;
}

/** Наплечник лича: три кованые пластины внахлёст с отбитым краем, поверх — костяные шпоры. s — сторона. */
export function lichPauldron(s: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(sculpt(`undead|pauldron|${s}`, () => {
    const c: Clay[] = [];
    for (let i = 2; i >= 0; i--) {
      const r = 0.29 + i * 0.022, y = 0.05 - i * 0.075, x = s * i * 0.035;
      c.push({ a: [x, y, 0], s: [r * 1.05, r * 0.82, r * 1.08], rot: [0, 0, -s * 0.16 * i], k: 0.006 });
      c.push({ a: [x + s * 0.0, y - 0.3, 0], box: [0.6, 0.245, 0.6], r: 0.005, k: 0.006, cut: true });
      // Валик по краю пластины
      for (let j = 0; j < 20; j++) {
        const p = (t: number): V3 => [x + Math.sin(t) * r * 1.035, y - 0.047, Math.cos(t) * r * 1.065];
        c.push({ a: p((j / 20) * Math.PI * 2), b: p(((j + 1) / 20) * Math.PI * 2), r: 0.0165, k: 0.01 });
      }
    }
    c.push(...chain([[-s * 0.1, 0.27, -0.02], [s * 0.1, 0.29, 0], [s * 0.26, 0.2, 0], [s * 0.36, 0.02, 0]], 0.03, 0.022, 0.03));
    c.push({ a: [0, -0.32, 0], s: [0.3, 0.32, 0.3], k: 0.01, cut: true });
    c.push({ a: [s * 0.37, -0.1, 0.12], r: 0.05, k: 0.006, cut: true });
    return c;
  }, { cell: 0.022, col: 0xffffff, uv: 1.6, ao: 0.6, reach: 0.06, bump: (x, y, z) => fbm3(x * 7, y * 7, z * 7) * 0.008 + chips(x, y, z, 9) * 0.004, paint: (c, x, y, z, _n, open) => {
    const m = fbm3(x * 5, y * 3, z * 5), e = ss(open, 1.0, 1.22);
    c.setRGB(0.075, 0.085, 0.105).lerp(VERD, ss(m, 0.05, 0.4) * 0.5).lerp(EDGE, e * 0.45);
    c.multiplyScalar(0.55 + 0.55 * ss(open, 0.25, 0.95));
  } }), 0xffffff, { map: fine() ? metalTex() : undefined, metal: 0.65, rough: 0.42, outline: false }));
  for (let i = 0; i < 5; i++) {
    const a = -1.15 + i * 0.55, h = 0.3 - Math.abs(i - 2) * 0.05, cs = Math.cos(a), sn = Math.sin(a);
    g.add(part(horn(`lichspur|${s}|${i}`, [[s * cs * 0.2, 0.16 - Math.abs(sn) * 0.05, -sn * 0.22], [s * cs * 0.32, 0.27, -sn * 0.33], [s * cs * 0.36, 0.27 + h, -sn * 0.36 - 0.03]], 0.042, 0.004, { rings: 4, ridge: 0.1, seg: 9, base: 0x6a5638, tip: 0xe6dab8 }), 0xffffff, { rough: 0.5, outline: false }));
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------------

const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
const jelly = new Map<number, THREE.MeshStandardMaterial>();

/** Студень: по краю плотный и светлый, посередине на просвет видно, что внутри; низ темнее. */
function jellyMat(hue: number): THREE.MeshStandardMaterial {
  let m = jelly.get(hue);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: new THREE.Color(hue), vertexColors: true, roughness: 0.12, metalness: 0, transparent: true, envMapIntensity: 0.9 });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float jf = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        diffuseColor.a = max(mix(0.56, 0.96, pow(jf, 1.6)), 1.0 - smoothstep(0.1, 0.45, vColor.r) * 0.6);
        totalEmissiveRadiance += diffuseColor.rgb * (0.12 + 0.5 * pow(jf, 2.4)) + vec3(0.2, 0.24, 0.2) * pow(jf, 5.0);`,
      );
    };
    m.customProgramCacheKey = () => 'jelly';
    jelly.set(hue, m);
  }
  return m;
}

export interface SlimeRig {
  group: THREE.Group;
  /** Проглоченное и ядро: покачиваются внутри. */
  inner: THREE.Group;
  jaw: THREE.Group;
}

/** Слизень: оплывший ком с тяжёлым надбровьем, пастью и потёками; внутри — ядро, череп, кости и ржавый клинок. */
export function buildSlime(hue: number): SlimeRig {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  const dark = new THREE.Color(hue).multiplyScalar(0.5).getHex();
  // Ядро с прожилками
  inner.add(part(sculpt('slime|core', () => [
    { a: [-0.1, 0.34, -0.12], s: [0.17, 0.15, 0.16] },
    { a: [-0.02, 0.28, -0.05], r: 0.1, k: 0.08 },
    { a: [-0.2, 0.26, -0.06], r: 0.07, k: 0.07 },
  ], { cell: 0.034, col: 0xffffff, uv: 2, ao: 0.6, reach: 0.06, bump: (x, y, z) => fbm3(x * 12, y * 12, z * 12) * 0.02, paint: (c, x, y, z) => void c.multiplyScalar(0.7 + 0.6 * ss(Math.abs(noise3(x * 11, y * 11, z * 11)), 0, 0.12)) }), dark, { rough: 0.3, outline: false }));
  const { head: sk, jaw } = skull(fine());
  sk.scale.setScalar(0.62);
  sk.position.set(0.17, 0.36, 0.08);
  sk.rotation.set(-0.35, 0.65, 0.5);
  jaw.rotation.x = 0.35;
  inner.add(sk);
  if (fine()) {
    const b = bone(longBone('slime', 0.3, 0.022, null, 0.022), { pos: [-0.22, 0.44, 0.12], rot: [0.5, 0.3, 1.1] });
    inner.add(b);
    // Обломок меча
    inner.add(part(sculpt('slime|sword', () => [
      { a: [0, 0, 0], b: [0, 0.26, 0], r: 0.02 },
      { a: [0, 0.13, 0.022], box: [0.05, 0.2, 0.012], r: 0.002, k: 0.003, cut: true },
      { a: [0, 0.13, -0.022], box: [0.05, 0.2, 0.012], r: 0.002, k: 0.003, cut: true },
      { a: [-0.062, 0, 0], b: [0.062, 0, 0], r: 0.013, k: 0.004 },
      { a: [0, 0, 0], b: [0, -0.1, 0], r: 0.012, k: 0.004 },
      { a: [0, -0.115, 0], r: 0.022, k: 0.004 },
    ], { cell: 0.013, col: 0xffffff, uv: 3, paint: rusty(2, 0.45) }), 0xffffff, { pos: [-0.05, 0.42, 0.2], rot: [0.4, 0.2, -1.0], metal: 0.6, rough: 0.5, outline: false }));
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.16 + (i % 4) * 0.07;
      inner.add(part(new THREE.SphereGeometry(0.014 + (i % 3) * 0.009, 8, 6), new THREE.Color(hue).lerp(new THREE.Color(0xffffff), 0.6).getHex(), { pos: [Math.cos(a) * r, 0.22 + ((i * 5) % 9) * 0.05, Math.sin(a) * r], rough: 0.1, outline: false }));
    }
  }
  inner.userData.anim = true;
  group.add(inner);
  const body = new THREE.Mesh(sculpt('slime|body', () => {
    const c: Clay[] = [
      { a: [0, 0.36, -0.02], s: [0.47, 0.4, 0.46] },
      { a: [0.1, 0.62, -0.1], s: [0.24, 0.2, 0.24], k: 0.16 },
      { a: [-0.22, 0.52, -0.12], s: [0.2, 0.18, 0.22], k: 0.14 },
      { a: [0, 0.12, 0], s: [0.56, 0.17, 0.55], k: 0.14 },
      { a: [0.02, 0.02, -0.02], s: [0.66, 0.055, 0.64], k: 0.09 },
      // Нависшие брови, щёки
      { a: [0.04, 0.585, 0.39], b: [0.27, 0.665, 0.25], r: 0.05, r2: 0.058, k: 0.07 },
      { a: [-0.04, 0.585, 0.39], b: [-0.27, 0.665, 0.25], r: 0.05, r2: 0.058, k: 0.07 },
      { a: [0.15, 0.51, 0.45], s: [0.085, 0.066, 0.09], rot: [0, 0, 0.35], k: 0.03, cut: true },
      { a: [-0.15, 0.51, 0.45], s: [0.085, 0.066, 0.09], rot: [0, 0, -0.35], k: 0.03, cut: true },
      // Пасть с нитями слизи
      { a: [0, 0.29, 0.44], s: [0.27, 0.1, 0.15], rot: [0.1, 0, 0], k: 0.04, cut: true, col: 0x101010 },
      { a: [0, 0.17, 0.44], b: [0.2, 0.22, 0.37], r: 0.045, r2: 0.04, k: 0.05 },
      { a: [0, 0.17, 0.44], b: [-0.2, 0.22, 0.37], r: 0.045, r2: 0.04, k: 0.05 },
      ...[[-0.13, 0.013], [-0.045, 0.017], [0.07, 0.012], [0.15, 0.015]].map(([x, r]): Clay => ({ a: [x, 0.36, 0.42 - Math.abs(x) * 0.25], b: [x * 1.05, 0.19, 0.43 - Math.abs(x) * 0.25], r: r * 1.3, r2: r, k: 0.03 })),
    ];
    // Потёки и лужицы у основания, капли на темени
    for (let i = 0; i < 11; i++) {
      const h = Math.abs(Math.sin(i * 51.3) * 97.1) % 1, a = ((i + h * 0.8) / 11) * Math.PI * 2 + 0.3;
      c.push({ a: [Math.sin(a) * 0.45, 0.2 + h * 0.34, Math.cos(a) * 0.43], b: [Math.sin(a) * (0.54 + h * 0.04), 0.08, Math.cos(a) * (0.53 + h * 0.04)], r: 0.02 + h * 0.015, r2: 0.05 + h * 0.025, k: 0.09 });
      if (i % 2) c.push({ a: [Math.sin(a) * (0.64 + h * 0.08), 0.015, Math.cos(a) * (0.62 + h * 0.08)], s: [0.1 + h * 0.05, 0.045, 0.09 + h * 0.03], k: 0.08 });
    }
    return c;
  }, { cell: 0.033, col: 0xffffff, ao: 0.35, reach: 0.1, floor: 0, bump: (x, y, z) => fbm3(x * 5, y * 5, z * 5) * 0.022, paint: (c, _x, y) => void c.multiplyScalar(0.62 + 0.5 * ss(y, 0, 0.7)) }), jellyMat(hue));
  // Сначала — только глубина: иначе сквозь студень видны его же складки с дальней стороны
  const pre = new THREE.Mesh(body.geometry, depthOnly);
  pre.renderOrder = 1;
  body.renderOrder = 2;
  group.add(pre, body);
  // Глаза: горят в глубине впадин
  group.add(lights('slime', [-1, 1].flatMap((s) => [[[s * 0.15, 0.5, 0.375], 0.05, 0xffe23a, [1.25, 0.8, 0.6], s * 0.35], [[s * 0.145, 0.5, 0.4], 0.02, 0x1a1206, [0.7, 1.7, 0.6], 0]] as [V3, number, number, V3, number][])));
  group.userData.anim = true;
  return { group, inner, jaw };
}
