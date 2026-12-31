import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '@game/shared';
import { fine } from './details';
import { DETAIL } from './detail';
import { smoothNormals } from './anatomy';
import { shadeHex } from './architecture';
import { lathe, plate, tube } from './forge';
import { branchTo, gnarled } from './mobs';
import { boulderGeo } from './rocks';
import { horn } from './sculpt';
import { barkTex, clothTex, endGrainTex, hideTex, rockTex, woodTex } from './textures';
import { G, part, toon } from './toon';
import { ramSkull, skull } from './undead';

/** Обстановка лагерей и логов открытого мира: кости, черепа, менгиры, шатёр огра, котёл, частокол, сухие деревья. */

type V3 = [number, number, number];
const BONE = 0xe4d8bc;

/** Кость с утолщёнными концами, лежит вдоль x. */
export function boneProp(len: number, seed = 0): THREE.Group {
  const g = new THREE.Group();
  const r = 0.028 + len * 0.012, c = seed % 3 ? BONE : 0xd2c4a4;
  g.add(part(tube(`bone${seed % 4}`, [[-0.5, 0, 0], [-0.2, 0.02, 0.03 * ((seed % 3) - 1)], [0.2, 0.015, 0.02], [0.5, 0, 0]], r, r * 0.9, 7, 10), c, { scale: [len, 1, 1], outline: false }));
  for (const s of [-1, 1]) for (const k of [-1, 1]) g.add(part(G.sphere(1, 8, 6), c, { pos: [s * len * 0.5, 0, k * r * 0.8], scale: [r * 1.25, r * 1.15, r * 1.15], outline: false }));
  return g;
}

/** Рёбра туши торчат дугами из земли. */
export function ribCage(n = 5, s = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(part(tube('ribSpine', [[0, 0.06, -0.8], [0, 0.12, -0.2], [0, 0.1, 0.4], [0, 0.03, 0.85]], 0.05, 0.03, 7, 14), BONE, { outline: false }));
  for (let i = 0; i < n; i++) {
    const z = -0.6 + (i / (n - 1)) * 1.15, k = 0.72 + 0.35 * Math.sin((i / (n - 1)) * Math.PI);
    for (const sd of [-1, 1]) {
      // Одно ребро обломано
      const brk = i === 1 && sd > 0 ? 0.55 : 1;
      const pts = ([[0.03, 0.1, 0], [0.34, 0.34, 0.03], [0.44, 0.68 * brk + 0.1 * (1 - brk), 0.06], [0.24 + 0.2 * (1 - brk), 0.98 * brk, 0.08]] as V3[]).map(([x, y, q]): V3 => [x * sd * k, y * k, q]);
      const m = part(tube(`rib${i}|${sd}`, pts, 0.036, brk < 1 ? 0.028 : 0.012, 6, 14), i % 2 ? BONE : 0xd8caa8, { pos: [0, 0, z], outline: false });
      g.add(m);
    }
  }
  g.scale.setScalar(s);
  return g;
}

/** Череп на земле: человечий или рогатый бараний. */
export function skullProp(kind: 'man' | 'ram', s = 1): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'man' || !fine()) g.add(skull().head);
  else {
    const r = ramSkull();
    r.rotation.x = -0.7;
    for (const sd of [-1, 1]) {
      const pts = ([[0.07, 0.15, -0.02], [0.2, 0.24, -0.1], [0.32, 0.16, -0.16], [0.33, 0.0, -0.08], [0.24, -0.04, 0.04]] as V3[]).map(([x, y, z]): V3 => [x * sd, y, z]);
      r.add(part(horn(`campRam|${sd}`, pts, 0.055, 0.012, { rings: 12, ridge: 0.14, base: 0x6a5840, tip: 0xc8b48c }), 0xffffff, { outline: false }));
    }
    g.add(r);
  }
  g.scale.setScalar(s);
  return g;
}

/** Менгир: вытянутая глыба с мхом, вросшая в землю, у подножия камни. */
export function menhir(h: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(boulderGeo(20 + (seed % 6), true), 0x8c8e88, { pos: [0, h * 0.34, 0], scale: [0.5, h * 0.66, 0.38], rot: [0, seed, 0], map: rockTex(), vertexColors: true, outline: false }));
  for (let i = 0; i < 3; i++) g.add(part(boulderGeo(1 + ((seed + i) % 9), i === 0, true), 0x86888a, { pos: [Math.cos(i * 2.3 + seed) * 0.48, 0.04, Math.sin(i * 2.3 + seed) * 0.42], scale: [0.2 - i * 0.03, 0.14, 0.17], rot: [0, i, 0], map: rockTex(), vertexColors: true, outline: false }));
  return g;
}

/**
 * Корень старого дерева вдоль кривой: сечение не круглое (сверху гребень, по бокам — продольные жилы, скрученные вокруг оси), наплывы,
 * у мягких концов — сужение. Верх подёрнут мхом (цвет вершин), низ — сырой и тёмный.
 */
export function rootGeo(pts: [number, number, number][], r0: number, r1: number, seed: number, moss = 0.6): THREE.BufferGeometry {
  const fine = DETAIL.level >= 2;
  const nv = fine ? 18 : 8, ns = fine ? 44 : 14;
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const P = new THREE.Vector3(), T = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const len = curve.getLength();
  for (let i = 0; i <= ns; i++) {
    const t = i / ns;
    curve.getPoint(t, P);
    curve.getTangent(t, T);
    S.crossVectors(T, up).normalize();
    U.crossVectors(S, T);
    // Мелкие изгибы: корень огибает камни
    P.addScaledVector(S, Math.sin(t * 9 + seed * 2.3) * r0 * 0.28).addScaledVector(U, Math.sin(t * 13 + seed) * r0 * 0.1);
    const r = THREE.MathUtils.lerp(r0, r1, Math.pow(t, 0.85)) * (1 + 0.14 * Math.sin(t * 17 + seed * 5) * Math.sin(t * 7 + seed));
    for (let j = 0; j <= nv; j++) {
      const a = (j / nv) * Math.PI * 2, tw = a + t * 2.6 + seed;
      const c = Math.cos(a), n = Math.sin(a);
      const vein = Math.pow(Math.abs(Math.sin(tw * 2.5)), 0.55) - 0.55 + 0.35 * Math.sin(tw * 6 + t * 11);
      const k = r * (1 + vein * 0.2 + Math.max(0, n) * 0.16);
      pos.push(P.x + S.x * c * k * 1.12 + U.x * n * k, P.y + S.y * c * k * 1.12 + U.y * n * k, P.z + S.z * c * k * 1.12 + U.z * n * k);
      uv.push((j / nv) * 2, (t * len) / (Math.PI * r0));
      const patch = THREE.MathUtils.smoothstep(n * 0.75 + Math.sin(t * 11 + seed * 3 + a) * 0.35 + Math.sin(t * 29 + a * 3) * 0.16, 0.28, 0.72) * moss;
      const shade = 0.62 + 0.38 * THREE.MathUtils.smoothstep(n, -0.7, 0.5) + vein * 0.24;
      col.push((1 + (0.62 - 1) * patch) * shade, (1 + (1.12 - 1) * patch) * shade, (1 + (0.42 - 1) * patch) * shade);
    }
  }
  for (let i = 0; i < ns; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return smoothNormals(g);
}

/** Сухое дерево: узловатый ствол и кривые ветви. */
export function deadTree(seed = 1): THREE.Group {
  const g = new THREE.Group();
  const rr = new Rng(seed * 13 + 1);
  const bark = 0x7c6a58;
  g.add(part(gnarled(-0.05, 2.5, (t) => 0.24 * (1 - t * 0.62) + 0.2 * Math.max(0, 1 - t / 0.16) ** 2, seed * 1.7, 7, 1.1), bark, { map: barkTex(), outline: false }));
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.2 + rr.range(-0.3, 0.3), y = 1.15 + i * 0.25, l = rr.range(0.7, 1.15) * (1 - i * 0.06);
    const A = V(0, y, 0), M = V(Math.cos(a) * l * 0.6, y + l * 0.42, Math.sin(a) * l * 0.6), B = V(Math.cos(a + 0.35) * l, y + l * 1.05, Math.sin(a + 0.35) * l);
    g.add(branchTo(A, M, 0.075, 0.045, bark, i), branchTo(M, B, 0.045, 0.01, bark, i + 3));
    g.add(branchTo(M, M.clone().add(V(Math.cos(a - 0.9) * l * 0.4, l * 0.22, Math.sin(a - 0.9) * l * 0.4)), 0.03, 0.007, bark, i + 9));
  }
  return g;
}

/** Кол частокола: бревно с затёсанным остриём. */
export function stake(h: number, r: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(tube(`stake${seed % 3}`, [[0, 0, 0], [0.03 * ((seed % 3) - 1), 0.35, 0.02], [0, 0.72, -0.02], [0.01, 1, 0]], 1, 0.9, 9, 8), seed % 2 ? 0x7a5636 : 0x6c4a2c, { scale: [r, h, r], map: barkTex(), outline: false }));
  g.add(part(G.cone(r * 0.94, r * 2.4, 9), 0xc49862, { pos: [0.01 * r, h + r * 1.15, 0], map: woodTex(), outline: false }));
  return g;
}

/** Чёрный котёл с ушками и ободом: варево с пузырями, вокруг закопчённые камни. */
export function cauldron(): THREE.Group {
  const g = new THREE.Group();
  const IRON = 0x34343a;
  g.add(part(lathe('cauldron2', [[0.0, 0.12], [0.3, 0.15], [0.55, 0.3], [0.68, 0.56], [0.66, 0.8], [0.56, 0.98], [0.6, 1.03], [0.64, 1.08], [0.6, 1.11], [0.53, 1.06], [0.5, 0.98]], 20), IRON, { metal: 0.65, rough: 0.55, outline: false }));
  g.add(part(G.cyl(0.52, 0.52, 0.03, 20), 0x6a8a2a, { pos: [0, 1.0, 0], rough: 0.25, metal: 0.05, outline: false }));
  for (const [x, z, r] of [[0.15, 0.1, 0.09], [-0.2, 0.16, 0.06], [0.02, -0.22, 0.11], [-0.28, -0.1, 0.05], [0.3, -0.14, 0.05]]) g.add(part(G.sphere(r, 10, 6), 0x9aba4a, { pos: [x, 1.01, z], scale: [1, 0.6, 1], rough: 0.2, metal: 0.05, outline: false }));
  for (const s of [-1, 1]) g.add(part(G.torus(0.11, 0.026, Math.PI * 2, 7, 14), IRON, { pos: [s * 0.67, 0.86, 0], rot: [0, Math.PI / 2, 0.3 * s], metal: 0.65, rough: 0.55, outline: false }));
  for (let i = 0; i < 9; i++) g.add(part(G.sphere(0.022, 6, 4), 0x5a5a62, { pos: [Math.cos(i * 0.698) * 0.625, 0.92, Math.sin(i * 0.698) * 0.625], metal: 0.65, outline: false }));
  for (let i = 0; i < 3; i++) g.add(part(boulderGeo(4 + i, false, true), 0x6a6460, { pos: [Math.cos(i * 2.09) * 0.42, 0.12, Math.sin(i * 2.09) * 0.42], scale: [0.26, 0.22, 0.24], rot: [0, i, 0], map: rockTex(), vertexColors: true, outline: false }));
  // Черпак
  g.add(part(tube('ladle', [[0.1, 0.95, 0.12], [0.3, 1.35, 0.3], [0.42, 1.62, 0.42]], 0.028, 0.022, 6, 8), 0x8a6238, { map: woodTex(), outline: false }));
  return g;
}

/** Шатёр огра: шкуры на жердях внахлёст, швы, полог откинут, у входа — клыки. */
export function hideTent(): THREE.Group {
  const g = new THREE.Group();
  const N = 11, H = 3.4, R = 2.65;
  const GAP = 0.34; // половина проёма, рад
  const rr = new Rng(21);
  const cols = [0x8f6c48, 0x7c5a3a, 0xa07c56, 0x86643f];
  // Полотнища между жердями: каждая шкура чуть провисает и заходит на соседнюю
  for (let i = 0; i < N; i++) {
    const a0 = GAP + (i / N) * (Math.PI * 2 - GAP * 2), a1 = GAP + ((i + 1.08) / N) * (Math.PI * 2 - GAP * 2);
    const nu = fine() ? 7 : 2, nv = fine() ? 10 : 3;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const lift = 0.012 + (i % 2) * 0.03, hem = rr.range(0.02, 0.12);
    for (let v = 0; v <= nv; v++)
      for (let u = 0; u <= nu; u++) {
        const t = v / nv, s = u / nu, a = a0 + (a1 - a0) * s;
        const sag = Math.sin(s * Math.PI) * 0.16 * Math.sin(Math.min(1, t * 1.25) * Math.PI);
        const r = (R + (0.24 - R) * t) * (1 - sag * 0.5) + lift;
        const y = H * t + (v === 0 ? hem * Math.sin(s * 9 + i) * 0.6 + 0.04 : 0);
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
        uv.push(s * 0.9 + i * 0.37, t * 2.2);
      }
    for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
      const p = v * (nu + 1) + u, q = p + nu + 1;
      idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(part(geo, cols[(i * 3) % 4], { map: hideTex(), side: THREE.DoubleSide, outline: false }));
    // Шов: крупные стежки жилой по краю шкуры
    if (fine()) for (let k = 0; k < 7; k++) {
      const t = 0.08 + k * 0.12, r = R + (0.24 - R) * t + 0.05;
      g.add(part(G.box(0.16, 0.022, 0.022), 0xd8c49a, { pos: [Math.sin(a0 + 0.03) * r, H * t, Math.cos(a0 + 0.03) * r], rot: [0, a0, k % 2 ? 0.5 : -0.5], outline: false }));
    }
  }
  // Жерди крест-накрест над верхушкой
  for (let i = 0; i < 7; i++) {
    const a = 0.42 + (i / 6) * (Math.PI * 2 - 0.84), l = rr.range(4.1, 4.6);
    const from = new THREE.Vector3(Math.sin(a) * (R - 0.1), 0, Math.cos(a) * (R - 0.1)), dir = new THREE.Vector3(-Math.sin(a) * (R - 0.02), H * 1.02, -Math.cos(a) * (R - 0.02)).normalize();
    const m = part(tube(`tentPole${i % 2}`, [[0, 0, 0], [0.03, 0.5, 0.01], [0, 1, 0]], 0.065, 0.04, 7, 6), 0x6a4a2c, { map: barkTex(), outline: false });
    m.scale.set(1, l, 1);
    m.position.copy(from);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.add(m);
  }
  g.add(part(G.torus(0.27, 0.05, Math.PI * 2, 6, 18), 0xc8b084, { pos: [0, H - 0.12, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  // Тёмное нутро, клыки по сторонам входа и череп над ним
  g.add(part(G.cone(1.9, 2.5, 12), 0x17100b, { pos: [0, 1.25, -0.25], outline: false }));
  for (const s of [-1, 1]) g.add(part(horn(`tentTusk|${s}`, [[s * 1.02, -0.05, 2.62], [s * 1.12, 0.75, 2.8], [s * 0.86, 1.55, 2.55], [s * 0.42, 2.0, 2.1]], 0.13, 0.02, { base: 0xa89468, tip: 0xeee4c8, rings: 3, ridge: 0.05 }), 0xffffff, { outline: false }));
  const sk = skullProp('ram', 1.5);
  sk.position.set(0, 2.15, 1.36);
  sk.rotation.x = 0.35;
  g.add(sk);
  return g;
}

/** Столб-тотем огра: резные зарубки, рогатый череп, полотнище с бахромой, связка костей. */
export function skullTotem(seed: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(gnarled(-0.05, 3.0, (t) => 0.15 - 0.045 * t + 0.09 * Math.max(0, 1 - t / 0.12) ** 2, seed, 6, 0.3), 0x7a5636, { map: barkTex(), outline: false }));
  for (const y of [0.75, 0.95, 1.15]) g.add(part(G.torus(0.145, 0.022, Math.PI * 2, 5, 14), y === 0.95 ? 0xc84a2a : 0xe0c88a, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  const sk = skullProp('ram', 1.7);
  sk.position.set(0, 3.12, 0.06);
  g.add(sk);
  g.add(part(tube('totBar', [[-0.55, 0, 0], [0, 0.03, 0.02], [0.55, 0, 0]], 0.035, 0.03, 6, 8), 0x6a4a2c, { pos: [0, 2.62, 0.13], map: barkTex(), outline: false }));
  // Полотнище с рваным низом
  const w = 0.42, nx = 8, ny = 6, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const s = i / nx - 0.5, t = j / ny;
    const drop = 0.92 * t * (t === 1 ? 1 - 0.28 * ((i * 7 + seed) % 3) * 0.5 : 1);
    pos.push(s * 2 * w, -drop, 0.05 * Math.sin(s * 9 + seed) * t + 0.03);
    uv.push(s * 2, t * 2);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const f = new THREE.BufferGeometry();
  f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  f.setIndex(idx);
  f.computeVertexNormals();
  g.add(part(f, 0x9a3020, { pos: [0, 2.6, 0.15], map: clothTex(), side: THREE.DoubleSide, outline: false }));
  // Отпечаток ладони краской: пятно и пальцы
  g.add(part(G.cyl(0.1, 0.1, 0.008, 12), 0xe8d8b0, { pos: [0, 2.2, 0.2], rot: [Math.PI / 2, 0, 0], outline: false }));
  for (let i = 0; i < 4; i++) g.add(part(G.capsule(0.021, 0.075), 0xe8d8b0, { pos: [-0.075 + i * 0.05, 2.35 - Math.abs(i - 1.5) * 0.014, 0.198], rot: [0, 0, (1.5 - i) * 0.12], scale: [1, 1, 0.3], outline: false }));
  for (const s of [-1, 1]) {
    const b = boneProp(0.34, seed + s);
    b.position.set(s * 0.52, 2.38, 0.14);
    b.rotation.z = Math.PI / 2 + s * 0.12;
    g.add(b);
  }
  return g;
}

/** Светящиеся грибы рощи одной сеткой: ножка, шляпка-колокол, пластинки снизу, пятнышки. spots — [x, z, размер, поворот, наклон]. */
export function glowShrooms(spots: [number, number, number, number, number][]): THREE.Mesh {
  const parts: [THREE.BufferGeometry, number, THREE.Matrix4][] = [
    [tube('gshStem', [[0, 0, 0], [0.012, 0.1, 0.006], [0, 0.2, 0]], 0.036, 0.02, 7, 6), 0x9ab8a4, new THREE.Matrix4()],
    [lathe('gshroom', [[0.13, 0.15], [0.135, 0.175], [0.115, 0.235], [0.07, 0.285], [0.001, 0.3]], 14), 0x2fa08c, new THREE.Matrix4()],
    [G.cyl(0.128, 0.02, 0.05, 14), 0x9cf4d4, new THREE.Matrix4().makeTranslation(0, 0.135, 0)],
    ...Array.from({ length: 5 }, (_, i): [THREE.BufferGeometry, number, THREE.Matrix4] => [G.sphere(0.013, 6, 4), 0xe0fff2, new THREE.Matrix4().makeTranslation(Math.cos(i * 1.4) * 0.085, 0.262, Math.sin(i * 1.4) * 0.085)]),
  ];
  const all: THREE.BufferGeometry[] = [], c = new THREE.Color(), M = new THREE.Matrix4();
  for (const [x, z, k, turn, lean] of spots) {
    M.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, turn, lean * 0.6)), new THREE.Vector3(k, k, k));
    for (const [geo, col, at] of parts) {
      const q = geo.index ? geo.toNonIndexed() : geo.clone();
      for (const a of Object.keys(q.attributes)) if (a !== 'position' && a !== 'normal') q.deleteAttribute(a);
      q.applyMatrix4(at);
      c.set(col);
      // Светится из-под шляпки: у кромки ярче, к макушке и у земли темнее
      const y = q.attributes.position;
      q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: y.count }, (_, i) => { const h = y.getY(i), k = h < 0.15 ? 0.35 + h * 4.6 : Math.max(0.42, 1.25 - (h - 0.15) * 5.4); return [c.r * k, c.g * k, c.b * k]; }).flat(), 3));
      q.applyMatrix4(M);
      all.push(q);
    }
  }
  return new THREE.Mesh(mergeGeometries(all)!, toon(0xffffff, { vertexColors: true, emissive: 0x0f9a78, emissiveIntensity: 0.24 }));
}

/** Поваленное бревно с трутовиками и мхом, спил светлый. */
export function fallenTrunk(len: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(gnarled(-len / 2, len / 2, (t) => 0.36 - 0.06 * t, 3.3, 9, 0.5), 0x74563a, { map: barkTex(), outline: false }));
  g.add(part(G.cyl(0.355, 0.355, 0.02, 20), 0xcaa46c, { pos: [0, -len / 2, 0], map: endGrainTex(), outline: false }));
  g.add(part(G.cyl(0.29, 0.29, 0.02, 20), 0xcaa46c, { pos: [0, len / 2, 0], map: endGrainTex(), outline: false }));
  for (let i = 0; i < 4; i++) g.add(part(G.halfSphere(0.15), i % 2 ? 0xc88a4c : 0xe0b478, { pos: [0.31, -len * 0.3 + i * 0.24, 0.12 - (i % 2) * 0.16], rot: [0, 0, -Math.PI / 2], scale: [1 - i * 0.12, 0.5, 1 - i * 0.1], outline: false }));
  return g;
}

/** Походная палатка: провисшее полотно на жерди, заплаты и строчка, откинутый полог, растяжки с колышками, постель внутри. Вход — +z. */
export function ridgeTent(col: number, seed = 0): THREE.Group {
  const g = new THREE.Group();
  const W = 1.05, H = 1.35, L = 1.15;
  const nu = fine() ? 14 : 5, nv = fine() ? 9 : 3;
  const cloth = clothTex();
  for (const s of [-1, 1]) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) {
      const t = v / nv, q = u / nu;
      // Полотно провисает между коньком и кольями, конёк — между стойками
      const ridge = H - 0.07 * Math.sin(q * Math.PI);
      const sag = 0.09 * Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.sin(q * Math.PI));
      const flare = t > 0.86 ? (t - 0.86) * 0.7 : 0;
      const wave = 0.016 * Math.sin(q * 22 + seed + s) * t;
      pos.push(s * (W * t + flare - sag * 0.55), ridge * (1 - t) - sag * 0.35 + 0.02, (q - 0.5) * 2 * L * (1 + 0.05 * t) + wave);
      uv.push(q * 2.4, t * 1.7);
    }
    for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
      const a = v * (nu + 1) + u, b = a + nu + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    g.add(part(geo, col, { map: cloth, side: THREE.DoubleSide, outline: false }));
    // Заплата со стежками
    if (fine() && s === (seed % 2 ? 1 : -1)) {
      const p = new THREE.Group();
      p.add(part(G.box(0.34, 0.28, 0.012), 0x8a5a48, { map: cloth, outline: false }));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, c = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a));
        p.add(part(G.box(0.05, 0.012, 0.01), 0xe8dcc0, { pos: [c ? Math.sign(Math.cos(a)) * 0.17 : Math.cos(a) * 0.17, c ? Math.sin(a) * 0.14 : Math.sign(Math.sin(a)) * 0.14, 0.01], rot: [0, 0, c ? 0 : Math.PI / 2], outline: false }));
      }
      p.position.set(s * 0.53, 0.68, 0.3);
      p.rotation.set(0, s * Math.PI / 2, 0);
      p.rotateX(-0.66);
      g.add(p);
    }
    for (const z of [-L, 0, L]) {
      g.add(part(G.cyl(0.02, 0.012, 0.22, 5), 0x6a4a2c, { pos: [s * (W + 0.42), 0.06, z * 1.12], rot: [0, 0, s * 0.35], outline: false }));
      g.add(part(tube(`tentRope${s}|${z}`, [[s * (W * 0.72), H * 0.3, z], [s * (W + 0.12), 0.24, z * 1.06], [s * (W + 0.42), 0.12, z * 1.12]], 0.011, 0.011, 4, 6), 0xd8c49a, { outline: false }));
    }
  }
  // Задняя стенка и откинутый полог
  const tri = (key: string, pts: [number, number][]) => part(plate(key, pts, 0.014, 0), shadeHex(col, 0.78), { map: cloth, outline: false });
  const back = tri('tentBack', [[-W * 0.96, 0.02], [W * 0.96, 0.02], [0, H - 0.02]]);
  back.position.z = -L + 0.03;
  g.add(back);
  for (const s of [-1, 1]) {
    const f = tri(`tentFlap${s}`, [[s * W * 0.97, 0.02], [s * W * 0.46, 0.02], [s * 0.03, H - 0.05]]);
    f.position.z = L - 0.02;
    f.rotation.y = s * -0.22;
    g.add(f);
    // Стойки крест-накрест над коньком
    for (const z of [-L, L]) g.add(part(tube(`tentCr${s}`, [[s * W * 1.0, 0, 0], [s * W * 0.42, 0.78, 0.01], [-s * 0.16, H + 0.24, 0]], 0.034, 0.024, 7, 8), 0x6a4a2c, { pos: [0, 0, z * 1.02], map: barkTex(), outline: false }));
  }
  g.add(part(tube('tentRidge', [[0, H, -L * 1.16], [0, H - 0.035, 0], [0, H, L * 1.16]], 0.03, 0.028, 7, 8), 0x6a4a2c, { map: barkTex(), outline: false }));
  // Постель: шкура и скатка
  g.add(part(G.box(0.72, 0.09, 1.7), 0x7a5a40, { pos: [0, 0.05, 0.05], map: hideTex(), outline: false }));
  g.add(part(G.capsule(0.13, 0.42), 0x9a3a30, { pos: [0, 0.17, -0.68], rot: [0, 0, Math.PI / 2], map: cloth, outline: false }));
  return g;
}

/** Мешок, перевязанный у горловины; припал набок. */
export function sackProp(seed = 0): THREE.Group {
  const g = new THREE.Group();
  const c = seed % 2 ? 0xc8ac7c : 0xb89a6a;
  g.add(part(lathe('sackB', [[0, 0], [0.2, 0.01], [0.27, 0.1], [0.27, 0.24], [0.2, 0.4], [0.09, 0.48], [0.06, 0.51]], 16), c, { map: clothTex(), outline: false }));
  g.add(part(lathe('sackT', [[0.06, 0.5], [0.1, 0.56], [0.14, 0.62], [0.11, 0.61], [0.05, 0.54]], 9), c, { map: clothTex(), side: THREE.DoubleSide, outline: false }));
  g.add(part(G.torus(0.068, 0.016, Math.PI * 2, 5, 14), 0x6a4a2c, { pos: [0, 0.505, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  g.rotation.set(0.1 * ((seed % 3) - 1), seed, 0.12 * ((seed % 2) * 2 - 1));
  return g;
}

/** Копьё у стойки: древко, втулка, листовидный наконечник, лента. */
export function rackSpear(seed: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(tube(`rsp${seed % 2}`, [[0, 0, 0], [0.008 * (seed % 2 ? 1 : -1), 0.7, 0], [0, 1.4, 0]], 0.022, 0.019, 7, 6), 0x8a6238, { map: woodTex(), outline: false }));
  g.add(part(plate('rspH', [[0, 0.3], [0.05, 0.1], [0.028, 0], [-0.028, 0], [-0.05, 0.1]], 0.024, 0.01), 0xc0c8d0, { pos: [0, 1.4, 0], metal: 0.85, rough: 0.3, outline: false }));
  g.add(part(G.cyl(0.028, 0.026, 0.1, 8), 0x5a5e68, { pos: [0, 1.38, 0], metal: 0.7, outline: false }));
  g.add(part(plate('rspR', [[0, 0], [0.13, -0.03], [0.1, -0.14], [0.03, -0.08]], 0.008, 0), [0xb03028, 0x3a5a8a, 0xc88a2a][seed % 3], { pos: [0.02, 1.32, 0.01], map: clothTex(), outline: false }));
  return g;
}
