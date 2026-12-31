import * as THREE from 'three';
import type { HeroClass } from '@game/shared';
import { own, SLIM, slim } from './bake';
import { atlasSolo } from './charAtlas';
import { DETAIL } from './detail';
import { memo } from './pace';
import { CHAR_RIM } from './toon';
import { textureAnisotropy } from './textures';

/**
 * Человеческие головы. Форма — настоящая анатомия (открытая модель MakeHuman, CC0; сборка — tools/art/heads): черты, возраст
 * и веки у каждого героя свои, сетка и развёртка у всех одна. Кожа (поры, губы, щетина, морщины) запечена в две картинки 512²:
 * цвет и рельеф (синий канал рельефа — блеск). Ресницы, брови и борода — тонкие ленты-волоски поверх кожи.
 *
 * Голова рисуется одной отрисовкой отдельно от общей склейки: у неё свой материал (мягкий свет в коже) и мимика (morph).
 */
export type HeadCls = HeroClass;
export const MORPHS = ['blink', 'angry', 'shout', 'pain', 'smile', 'noear'] as const;
export type Morph = (typeof MORPHS)[number];

interface Meta {
  eyes: [number, number, number, number][];
  scale: [number, number, number];
  mw: number;
  my: number;
  tip: [number, number, number];
  chin: [number, number, number];
  lip: [number, number];
  y: [number, number];
  sk: [number, number];
  strands: number;
  lashes: number;
  skin: string;
  eye: { iris?: string; iris2?: string; glow?: number; white?: string; pupil?: string; cat?: number };
  beard: boolean;
  hair?: string;
  /** Волчья голова оборотня: глаза повёрнуты наружу, окрас шерсти [спина, бока, светлое, рыжина]. */
  kind?: 'wolf';
  yaw?: number;
  coat?: [string, string, string, string];
  /** Во сколько раз развёртка шире единицы (волчья заходит за шов). */
  uvk?: number;
}
export interface RealHead extends Meta {
  id: string;
  geo: () => THREE.BufferGeometry;
  mat: THREE.MeshStandardMaterial;
  /** Точка черепа (без ушей) по долготе и высоте. */
  point: (phi: number, y: number, out: THREE.Vector3) => THREE.Vector3;
}

export interface Base {
  nv: number;
  tris: Uint16Array;
  uv: Uint16Array;
  dup: Uint16Array;
  morphs: { i: Uint16Array; d: Int16Array }[];
  ear: Uint16Array;
}
/** Головы, которыми пользуются герои. Нет головы — лицо рисует прежняя лепка (face.ts). */
export const HEADS: Partial<Record<HeadCls, RealHead>> = {};

/** Цвет волос героя: у каждой настоящей головы свой; k — светлее или темнее. */
export function hairOf(cls: HeadCls, def: number, k = 1): number {
  const h = HEADS[cls]?.hair;
  return h ? new THREE.Color(h).multiplyScalar(k).getHex() : def;
}

class Reader {
  at = 0;
  constructor(private b: ArrayBuffer) {}
  private take<T>(bytes: number, make: (at: number) => T): T {
    const r = make(this.at);
    this.at += bytes + ((4 - (bytes % 4)) % 4);
    return r;
  }
  u32 = (n: number) => this.take(n * 4, (a) => new Uint32Array(this.b, a, n));
  u16 = (n: number) => this.take(n * 2, (a) => new Uint16Array(this.b, a, n));
  i16 = (n: number) => this.take(n * 2, (a) => new Int16Array(this.b, a, n));
  u8 = (n: number) => this.take(n, (a) => new Uint8Array(this.b, a, n));
  i8 = (n: number) => this.take(n, (a) => new Int8Array(this.b, a, n));
}

/** Общая часть человеческих голов: сетка, развёртка, мимика. У волчьих голов — своя у каждой. */
export function readBase(buf: ArrayBuffer): Base {
  const r = new Reader(buf);
  const [nv, nt, nm] = r.u32(3);
  const tris = r.u16(nt * 3);
  const uv = r.u16(nv * 2);
  const dup = r.u16(nv);
  const morphs = Array.from({ length: nm }, () => {
    const n = r.u32(1)[0];
    return { i: r.u16(n), d: r.i16(n * 3) };
  });
  const ear = r.u16(r.u32(1)[0]);
  return { nv, tris, uv, dup, morphs, ear };
}

const Q = 1 / 40000;
const PAINT = 0.004;

/** Разобрать голову. Картинки уже загружены. */
export function readHead(id: string, B: Base, buf: ArrayBuffer, map: TexImageSource, relief: TexImageSource): RealHead {
  const r = new Reader(buf);
  const meta = JSON.parse(new TextDecoder().decode(r.u8(r.u32(1)[0]))) as Meta;
  const pos = r.i16(B.nv * 3);
  const col = r.u8(B.nv * 3);
  const [nh, nw] = meta.sk;
  const sk = r.i16(nh * nw);
  const n = meta.strands;
  const S = r.i16(n * 9);
  const side = r.i8(n * 3);
  const hair = r.u8(n * 3);
  const wide = r.u8(n);
  const vid = r.u16(n);
  const point: RealHead['point'] = (phi, y, out) => {
    const fy = Math.min(nh - 1.001, Math.max(0, ((y - meta.y[0]) / (meta.y[1] - meta.y[0])) * nh - 0.5));
    let fx = (phi / Math.PI / 2 + 0.5) * nw - 0.5;
    fx -= Math.floor(fx / nw) * nw;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const [u, v] = [fx - i, fy - j];
    const g = (a: number, b: number) => sk[b * nw + (a % nw)];
    let R = ((g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v) * Q;
    // Макушка сходится в точку
    if (y > meta.y[1] - 0.03) R *= Math.sqrt(Math.max(0, (meta.y[1] - y) / 0.03));
    return out.set(Math.sin(phi) * R, y, Math.cos(phi) * R - 0.01);
  };
  const build = () => buildGeo(B, meta, pos, col, { n, S, side, hair, wide, vid }, point);
  // Форма одна на всех героев класса. Прежнюю при смене качества не освобождаем: с ней ещё ходят собранные раньше герои
  const made = new Map<number, THREE.BufferGeometry>();
  const geo = () => {
    // Портрет в лавке рисует второй рендерер: ему нужна своя форма с вершинами, у общей их уже нет (slim)
    if (atlasSolo()) return own(build());
    return memo(made, DETAIL.level, () => slim(build(), false));
  };
  return { ...meta, id, geo, mat: faceMat(map, relief, meta.kind === 'wolf'), point };
}

function buildGeo(B: Base, meta: Meta, pos: Int16Array, col: Uint8Array, H: { n: number; S: Int16Array; side: Int8Array; hair: Uint8Array; wide: Uint8Array; vid: Uint16Array }, point: RealHead['point']): THREE.BufferGeometry {
  // Ресницы и брови — всем; бороду на низком качестве — реже
  const hairs: number[] = [];
  for (let i = 0; i < H.n; i++) if (DETAIL.level > 1 || i < meta.lashes || i % 3 === 0) hairs.push(i);
  const nh = hairs.length;
  const nv = B.nv + nh * 5;
  const P = new Float32Array(nv * 3);
  const N = new Float32Array(nv * 3);
  const C = new Float32Array(nv * 3);
  const U = new Float32Array(nv * 2);
  const idx = new Uint16Array(B.tris.length + nh * 9 + meta.lashes * 9);
  for (let i = 0; i < B.nv * 3; i++) {
    P[i] = pos[i] * Q;
    C[i] = (col[i] / 255) ** 2;
  }
  for (let i = 0; i < B.nv * 2; i++) U[i] = (B.uv[i] / (meta.uvk ? 65536 : 65535)) * (meta.uvk ?? 1);
  idx.set(B.tris);
  // Нормали: у вершин на шве развёртки — общие
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let t = 0; t < B.tris.length; t += 3) {
    const [i, j, k] = [B.tris[t], B.tris[t + 1], B.tris[t + 2]];
    a.fromArray(P, i * 3);
    b.fromArray(P, j * 3).sub(a);
    c.fromArray(P, k * 3).sub(a);
    b.cross(c);
    for (const q of [i, j, k]) {
      const o = B.dup[q] * 3;
      N[o] += b.x;
      N[o + 1] += b.y;
      N[o + 2] += b.z;
    }
  }
  for (let i = 0; i < B.nv; i++) {
    const o = B.dup[i] * 3;
    if (o === i * 3) a.fromArray(N, o).normalize().toArray(N, o);
    else a.fromArray(N, o).toArray(N, i * 3);
  }
  // Волосок — лента из трёх точек, сходит на нет; цвет — в вершинах, развёртка — в белом уголке картинки
  let vi = B.nv;
  let ii = B.tris.length;
  const near = new Uint16Array(nv);
  for (let i = 0; i < B.nv; i++) near[i] = i;
  for (const h of hairs) {
    const lash = h < meta.lashes;
    const w = (H.wide[h] / 20000) * (DETAIL.level > 1 ? 1 : 1.7);
    const v0 = vi;
    const rgb = new THREE.Color().setRGB(H.hair[h * 3] / 255, H.hair[h * 3 + 1] / 255, H.hair[h * 3 + 2] / 255, THREE.SRGBColorSpace);
    for (let k = 0; k < 5; k++) {
      const q = k < 2 ? 0 : k < 4 ? 1 : 2;
      const s = q === 2 ? 0 : (k % 2 ? 1 : -1) * w * (q ? 0.4 : 0.5);
      const m = H.vid[h] * 3;
      for (let d = 0; d < 3; d++) {
        P[vi * 3 + d] = H.S[h * 9 + q * 3 + d] * Q + (H.side[h * 3 + d] / 127) * s;
        N[vi * 3 + d] = N[m + d];
      }
      // Корни темнее кончиков: борода получает глубину
      const sh = lash ? 1 : [0.55, 0.95, 1.25][q];
      C[vi * 3] = rgb.r * sh;
      C[vi * 3 + 1] = rgb.g * sh;
      C[vi * 3 + 2] = rgb.b * sh;
      U[vi * 2] = U[vi * 2 + 1] = PAINT;
      near[vi] = H.vid[h];
      vi++;
    }
    const tri = [v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2, v0 + 2, v0 + 3, v0 + 4];
    for (const q of tri) idx[ii++] = q;
    if (lash) for (let q = 0; q < 9; q += 3) for (const e of [tri[q], tri[q + 2], tri[q + 1]]) idx[ii++] = e;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  // Мимика: сдвиги вершин; волоски едут вместе с кожей под корнем
  const attach = (M: Float32Array) => {
    for (let i = B.nv; i < nv; i++) for (let d = 0; d < 3; d++) M[i * 3 + d] = M[near[i] * 3 + d];
    return new THREE.BufferAttribute(M, 3);
  };
  const out: THREE.BufferAttribute[] = B.morphs.map((m) => {
    const M = new Float32Array(nv * 3);
    for (let k = 0; k < m.i.length; k++) for (let d = 0; d < 3; d++) M[m.i[k] * 3 + d] = (m.d[k * 3 + d] / 16000) * meta.scale[d];
    return attach(M);
  });
  // Под шлемом ухо прижато к голове (у волка этот сдвиг уже в его сетке)
  const M = meta.kind ? (out.pop()!.array as Float32Array) : new Float32Array(nv * 3);
  for (const i of B.ear) {
    a.fromArray(P, i * 3);
    point(Math.atan2(a.x, a.z + 0.01), a.y, b);
    M[i * 3] = b.x * 0.94 - a.x;
    M[i * 3 + 2] = b.z * 0.94 - a.z;
  }
  const press = attach(M);
  // Под шлемом шерсть на темени примята
  if (meta.kind)
    for (let v = B.nv; v < nv; v += 5)
      if (P[v * 3 + 1] > 0.02 && P[v * 3 + 2] < 0.27)
        for (let k = 2; k < 5; k++) for (let d = 0; d < 3; d++) M[(v + k) * 3 + d] += (P[v * 3 + d] - P[(v + k) * 3 + d]) * 0.75;
  out.push(press);
  g.morphAttributes.position = out;
  g.morphTargetsRelative = true;
  g.computeBoundingSphere();
  return g;
}

const GONE = new Float32Array(0);
/** Мимика после первой отрисовки живёт в видеопамяти: копию сдвигов можно отпустить (как вершины в slim). */
export function slimMorphs(this: THREE.Object3D) {
  const m = this as THREE.Mesh;
  m.onAfterRender = () => {};
  if (SLIM.on && !m.geometry.userData.own) for (const a of m.geometry.morphAttributes.position ?? []) (a as { array: unknown }).array = GONE;
}

/** Кожа: рассеянный свет заходит за край тени и там краснеет, блеск — по рисунку (лоб, нос, губы), край подсвечен, как у всей модели. */
function faceMat(map: TexImageSource, relief: TexImageSource, fur = false): THREE.MeshStandardMaterial {
  const tex = (img: TexImageSource, srgb: boolean) => {
    const t = new THREE.Texture(img as HTMLImageElement);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = textureAnisotropy();
    t.wrapS = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({ map: tex(map, true), normalMap: tex(relief, false), vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.6 });
  m.normalScale.set(1, 1);
  m.userData.real = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimK = CHAR_RIM;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float rimK;\nfloat skinK;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 skinN = texture2D(normalMap, vNormalMapUv).xyz;\n// Волоски и ресницы — не кожа: у них своя развёртка в уголке\nskinK = step(0.006, vMapUv.x + vMapUv.y - 0.004);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.85, 0.72 - 0.42 * skinN.z, skinK);')
      .replace('#include <normal_fragment_maps>', 'vec3 mapN = vec3(skinN.xy * 2.0 - 1.0, 0.0);\nmapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));\nnormal = normalize(tbn * mapN);')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rimF = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += (diffuseColor.rgb * 0.7 + vec3(0.2, 0.2, 0.22)) * pow(rimF, 3.0) * rimK * (0.25 + 0.45 * skinK);`,
      )
      .replace(
        '#include <lights_physical_pars_fragment>',
        THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );',
          `float nlRaw = dot( geometryNormal, directLight.direction );
          vec3 wrapW = ${fur ? 'vec3( 0.16, 0.15, 0.14 )' : 'vec3( 0.34, 0.11, 0.05 ) * skinK'};
          vec3 soft = pow( saturate( ( nlRaw + wrapW ) / ( 1.0 + wrapW ) ), 1.0 + wrapW );
          reflectedLight.directDiffuse += soft * directLight.color * BRDF_Lambert( material.diffuseColor );`,
        ),
      );
  };
  m.customProgramCacheKey = () => (fur ? 'real-fur' : 'real-skin');
  return m;
}
