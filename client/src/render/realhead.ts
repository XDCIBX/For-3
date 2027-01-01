import * as THREE from 'three';
import type { HeroClass } from '@game/shared';
import { own, SLIM, slim } from './bake';
import { atlasSolo } from './charAtlas';
import { DETAIL } from './detail';
import { hairBrdf } from './hairmat';
import { memo } from './pace';
import { CHAR_RIM } from './toon';
import { textureAnisotropy } from './textures';

/**
 * Человеческие головы. Форма — настоящая анатомия (открытая модель MakeHuman, CC0; сборка — tools/art/heads): черты, возраст
 * и веки у каждого героя свои, сетка и развёртка у всех одна. Кожа (поры, губы, щетина, морщины) запечена в две картинки 512²:
 * цвет и рельеф (синий канал рельефа — блеск). Ресницы, брови, короткая борода и шерсть — тонкие ленты-волоски поверх кожи
 * (длинные волосы и бороды — hair.ts); глаза считаются прямо в шейдере: радужка за роговицей, ободок, сосуды, влага.
 *
 * Голова рисуется одной отрисовкой отдельно от общей склейки: у неё свой материал (мягкий свет в коже) и мимика (morph).
 * Что за вершина — говорит aux.w: 0 — кожа, 1 — волосок, −1 — глаз.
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
  /** Насколько глаза открыты шире исходных: закрытые веки — мимика blink = 1 + open. */
  open?: number;
  skin: string;
  /** wide — зрачок (доля радужки), old — желтизна и сосуды белка. */
  eye: { iris?: string; iris2?: string; glow?: number; white?: string; pupil?: string; cat?: number; wide?: number; old?: number };
  beard: boolean;
  hair?: string;
  /** Волчья голова оборотня: глаза повёрнуты наружу, окрас шерсти [спина, бока, светлое, рыжина]. */
  kind?: 'wolf';
  yaw?: number;
  coat?: [string, string, string, string];
  /** Во сколько раз развёртка шире единицы (заходит за шов на затылке). */
  uvk: number;
  /** Сетка глазного яблока: сколько точек по азимуту и по высоте. */
  eg?: [number, number];
}
export interface RealHead extends Meta {
  id: string;
  geo: () => THREE.BufferGeometry;
  /** Материал лица — свой у каждого героя: у него свой взгляд (userData.gaze: вбок, вверх). */
  mat: () => THREE.MeshStandardMaterial;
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
  const lid = meta.eg ? r.u8(meta.eyes.length * meta.eg[0] * meta.eg[1]) : null;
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
  const build = () => buildGeo(B, meta, pos, col, { n, S, side, hair, wide, vid, lid }, point);
  // Форма одна на всех героев класса. Прежнюю при смене качества не освобождаем: с ней ещё ходят собранные раньше герои
  const made = new Map<number, THREE.BufferGeometry>();
  const geo = () => {
    // Портрет в лавке рисует второй рендерер: ему нужна своя форма с вершинами, у общей их уже нет (slim)
    if (atlasSolo()) return own(build());
    return memo(made, DETAIL.level, () => slim(build(), false));
  };
  return { ...meta, id, geo, mat: faceMat(map, relief, meta), point };
}

interface Hairs {
  n: number;
  S: Int16Array;
  side: Int8Array;
  hair: Uint8Array;
  wide: Uint8Array;
  vid: Uint16Array;
  lid: Uint8Array | null;
}

function buildGeo(B: Base, meta: Meta, pos: Int16Array, col: Uint8Array, H: Hairs, point: RealHead['point']): THREE.BufferGeometry {
  // Ресницы и брови — всем; бороду и шерсть на низком качестве — реже и шире
  const hairs: number[] = [];
  let lashes = 0;
  for (let i = 0; i < H.n; i++)
    if (DETAIL.level > 1 || i % 2 === 0) {
      hairs.push(i);
      if (i < meta.lashes) lashes++;
    }
  const [eu, ew] = meta.eg ?? [0, 0];
  const ne = H.lid ? meta.eyes.length * eu * ew : 0;
  const at = B.nv + hairs.length * 5;
  const nv = at + ne;
  const P = new Float32Array(nv * 3);
  const N = new Float32Array(nv * 3);
  const C = new Float32Array(nv * 3);
  const U = new Float32Array(nv * 2);
  const A = new Int8Array(nv * 4);
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(B.tris.length + (hairs.length + lashes) * 9 + (ne ? meta.eyes.length * (eu - 1) * (ew - 1) * 6 : 0));
  for (let i = 0; i < B.nv * 3; i++) {
    P[i] = pos[i] * Q;
    C[i] = (col[i] / 255) ** 2;
  }
  for (let i = 0; i < B.nv * 2; i++) U[i] = (B.uv[i] / 65536) * meta.uvk;
  idx.set(B.tris);
  // Нормали: у вершин на шве развёртки — общие
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const normals = (P: Float32Array, N: Float32Array) => {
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
  };
  normals(P, N);
  // Веко в покое сложено под бровью: закрытому нужны свои нормали (aux.xyz у вершин, которые едут при моргании)
  const blink = B.morphs[0];
  const shut = P.slice(0, B.nv * 3);
  const shutN = new Float32Array(B.nv * 3);
  const full = 1 + (meta.open ?? 0);
  for (let k = 0; k < blink.i.length; k++) for (let d = 0; d < 3; d++) shut[blink.i[k] * 3 + d] += (blink.d[k * 3 + d] / 16000) * meta.scale[d] * full;
  normals(shut, shutN);
  for (const i of blink.i) A.set([shutN[i * 3] * 127, shutN[i * 3 + 1] * 127, shutN[i * 3 + 2] * 127, 6], i * 4);
  let vi = B.nv;
  let ii = B.tris.length;
  const near = new Uint16Array(at);
  for (let i = 0; i < B.nv; i++) near[i] = i;
  const rgb = new THREE.Color();
  for (const h of hairs) {
    const lash = h < meta.lashes;
    const w = (H.wide[h] / 20000) * (DETAIL.level > 1 ? 1 : 1.8);
    const v0 = vi;
    const m = H.vid[h] * 3;
    rgb.setRGB(H.hair[h * 3] / 255, H.hair[h * 3 + 1] / 255, H.hair[h * 3 + 2] / 255, THREE.SRGBColorSpace);
    // Волосок — лента из трёх точек, сходит на нет
    for (let k = 0; k < 5; k++) {
      const q = k >> 1;
      const s = q === 2 ? 0 : (k % 2 ? 1 : -1) * w * (q ? 0.4 : 0.5);
      for (let d = 0; d < 3; d++) {
        P[vi * 3 + d] = H.S[h * 9 + q * 3 + d] * Q + (H.side[h * 3 + d] / 127) * s;
        N[vi * 3 + d] = N[m + d];
      }
      a.fromArray(H.S, h * 9 + Math.min(2, q + 1) * 3).sub(b.fromArray(H.S, h * 9 + Math.max(0, q - 1) * 3)).normalize();
      A.set([a.x * 127, a.y * 127, a.z * 127, 127], vi * 4);
      // Корни темнее кончиков: борода получает глубину
      const sh = lash ? 1 : [0.6, 1, 1.15][q];
      C[vi * 3] = rgb.r * sh;
      C[vi * 3 + 1] = rgb.g * sh;
      C[vi * 3 + 2] = rgb.b * sh;
      near[vi] = H.vid[h];
      vi++;
    }
    const tri = [v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2, v0 + 2, v0 + 3, v0 + 4];
    for (const q of tri) idx[ii++] = q;
    if (lash) for (let q = 0; q < 9; q += 3) for (const e of [tri[q], tri[q + 2], tri[q + 1]]) idx[ii++] = e;
  }
  // Глаза: гладкое яблоко; всё остальное рисует шейдер. Цвет — направление от середины глаза, развёртка — тень век
  if (H.lid)
    meta.eyes.forEach(([x, y, z, r], e) => {
      for (let j = 0; j < ew; j++)
        for (let i = 0; i < eu; i++) {
          const az = (((i / (eu - 1)) * 200 - 100) * Math.PI) / 180;
          const el = (((j / (ew - 1)) * 128 - 64) * Math.PI) / 180;
          a.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
          a.toArray(C, vi * 3);
          a.toArray(N, vi * 3);
          P.set([x + a.x * r * 0.985, y + a.y * r * 0.985, z + a.z * r * 0.985], vi * 3);
          U[vi * 2] = H.lid![(e * ew + j) * eu + i] / 255;
          U[vi * 2 + 1] = Math.sign(x);
          A[vi * 4 + 3] = -127;
          if (i && j) for (const q of [vi, vi - 1, vi - eu - 1, vi, vi - eu - 1, vi - eu]) idx[ii++] = q;
          vi++;
        }
    });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('aux', new THREE.BufferAttribute(A, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  // Мимика: сдвиги вершин; волоски едут вместе с кожей под корнем
  const attach = (M: Float32Array) => {
    for (let i = B.nv; i < at; i++) for (let d = 0; d < 3; d++) M[i * 3 + d] = M[near[i] * 3 + d];
    return new THREE.BufferAttribute(M, 3);
  };
  const out: THREE.BufferAttribute[] = B.morphs.map((m, n) => {
    const M = new Float32Array(nv * 3);
    for (let k = 0; k < m.i.length; k++) for (let d = 0; d < 3; d++) M[m.i[k] * 3 + d] = (m.d[k * 3 + d] / 16000) * meta.scale[d];
    const at = attach(M);
    // Верхние ресницы опускаются вместе с веком: у закрытого глаза они смотрят вниз
    if (n === 0)
      for (let h = 0, v = B.nv; h < lashes; h++, v += 5) {
        if (P[v * 3 + 13] < P[v * 3 + 1]) continue;
        for (let k = 2; k < 5; k++) M[(v + k) * 3 + 1] -= (1.7 * (P[(v + k) * 3 + 1] - P[v * 3 + 1]) + (k === 4 ? 0.012 : 0.006)) / full;
      }
    return at;
  });
  // Под шлемом ухо прижато к голове (у волка этот сдвиг уже в его сетке)
  const M = meta.kind ? (out.pop()!.array as Float32Array) : new Float32Array(nv * 3);
  for (const i of B.ear) {
    a.fromArray(P, i * 3);
    point(Math.atan2(a.x, a.z + 0.01), a.y, b);
    M[i * 3] = b.x * 0.94 - a.x;
    M[i * 3 + 2] = b.z * 0.94 - a.z;
  }
  out.push(attach(M));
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

/**
 * Глаз. d — направление от середины глаза, повёрнутое взглядом (зрачок в +z). Радужка лежит за роговицей: сбоку она смещается,
 * как настоящая. Вблизи видны волокна и сосуды, издали — ровный цвет. lid — сколько неба видно между веками.
 */
const EYE = /* glsl */ `
  uniform vec2 gaze; uniform vec3 iris1; uniform vec3 iris2; uniform vec3 sclera; uniform vec3 pupil; uniform vec4 eyeK;
  uniform mat3 normalMatrix;
  varying vec3 vEyeV;
  vec3 eyeN; vec3 eyeLit; float eyeRough; float eyeLid;
  float eh( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
  float en( float x, float y, float n ) {
    float i = floor( x ), f = fract( x ), j = floor( y ), g = fract( y );
    f = f * f * ( 3.0 - 2.0 * f ); g = g * g * ( 3.0 - 2.0 * g );
    return mix( mix( eh( vec2( mod( i, n ), j ) ), eh( vec2( mod( i + 1.0, n ), j ) ), f ), mix( eh( vec2( mod( i, n ), j + 1.0 ) ), eh( vec2( mod( i + 1.0, n ), j + 1.0 ) ), f ), g );
  }
  mat3 eyeTurn() {
    vec2 s = sin( gaze ), c = cos( gaze );
    // Столбцы: куда смотрят вправо, вверх и вперёд
    return mat3( vec3( c.x, 0.0, -s.x ), vec3( -s.x * s.y, c.y, -c.x * s.y ), vec3( s.x * c.y, s.y, c.x * c.y ) );
  }
  vec3 eyeColor( vec3 dir, float lid, float side ) {
    const float RI = 0.475;
    mat3 T = eyeTurn();
    vec3 d = normalize( dir ) * T, v = normalize( vEyeV ) * T;
    float r = length( d.xy );
    // Роговица выпуклее яблока; взгляд преломляется в ней и падает на радужку под ней
    float bulge = smoothstep( RI * 1.12, RI * 0.55, r );
    vec3 n = normalize( d + vec3( d.xy * 0.42 * bulge, 0.0 ) );
    eyeN = normalize( normalMatrix * ( T * n ) );
    vec3 q = refract( -v, n, 0.75 );
    float deep = max( 0.0, d.z + 0.05 * bulge - 0.885 );
    vec2 p = d.xy + q.xy / max( 0.25, -q.z ) * deep;
    float rho = length( p ) / RI, px = fwidth( r ) / RI;
    float near = 1.0 - smoothstep( 0.02, 0.10, px );
    float a = atan( p.y, p.x ) / 6.2831853 + 0.5;
    // Волокна: тонкие и широкие, от зрачка к краю; вокруг зрачка — свой венчик
    float f1 = en( a * 88.0, rho * 2.2, 88.0 ), f2 = en( a * 30.0 + 0.4 * f1, rho * 3.4 + 7.0, 30.0 ), f3 = en( a * 13.0, rho * 2.0 + 3.0, 13.0 );
    float ring = 0.47 + 0.07 * ( en( a * 17.0, 1.5, 17.0 ) - 0.5 );
    vec3 c = mix( iris2, iris1, smoothstep( ring - 0.06, 0.98, rho ) );
    c = mix( c, iris2 * vec3( 1.1, 0.95, 0.75 ), 0.45 * smoothstep( ring + 0.05, ring - 0.05, rho ) );
    c *= mix( 1.0, ( 0.45 + 0.75 * f1 ) * ( 0.6 + 0.8 * f2 ) * ( 0.75 + 0.5 * f3 ), near );
    c *= 1.0 - 0.45 * near * smoothstep( 0.05, 0.0, abs( rho - ring ) ) * f3;
    // Тёмный ободок и свет, собранный роговицей на нижней половине
    c *= 1.0 - 0.82 * smoothstep( 0.74, 1.0, rho );
    c *= mix( 0.32, 0.9, smoothstep( 0.75, -0.7, p.y / RI ) );
    float hole = eyeK.y > 0.5 ? length( p / vec2( 0.34, 1.35 ) ) / RI : rho;
    float pr = eyeK.x;
    c = mix( pupil, c, smoothstep( pr - 0.03 - px, pr + 0.04 + px, hole ) );
    // Белок: не белый; к уголкам розовее, к вискам — сосуды
    float ax = abs( dir.x );
    vec3 w = sclera * mix( vec3( 1.0 ), vec3( 0.86, 0.58, 0.50 ), 0.75 * smoothstep( 0.42, 0.95, ax ) );
    w = mix( w, w * vec3( 0.95, 0.90, 0.80 ), smoothstep( 0.5, 0.8, r ) * eyeK.w );
    vec2 k = vec2( atan( dir.y, dir.x * side ) * 9.0, r * 7.0 );
    float vein = abs( en( k.x + 1.6 * en( k.y * 1.7, k.x * 0.4, 97.0 ), k.y * 0.6, 97.0 ) - 0.5 );
    w = mix( w, vec3( 0.50, 0.13, 0.10 ), near * ( 0.18 + 0.4 * eyeK.w ) * smoothstep( 0.045, 0.0, vein ) * smoothstep( 0.55, 0.95, ax ) );
    // Слёзное мясцо у переносицы
    w = mix( w, vec3( 0.42, 0.13, 0.10 ), smoothstep( 0.56, 0.74, -dir.x * side ) );
    float rim = smoothstep( 0.93 - px, 1.07 + px, r / RI );
    c = mix( c, w, rim );
    eyeLid = smoothstep( 0.02, 0.70, lid );
    c *= mix( 0.10, 1.0, eyeLid ) * mix( 0.5, 1.0, smoothstep( 0.42, 0.0, dir.y ) );
    eyeRough = mix( 0.05, 0.16, rim );
    eyeLit = mix( c, vec3( 0.0 ), rim ) * eyeK.z;
    return c;
  }
  // Блик окна в зрачке: есть при любом свете, вместе с отражением неба и солнца
  vec3 eyeSpark( const in vec3 n, const in vec3 v ) {
    vec3 r = reflect( -v, n );
    float s = smoothstep( 0.972, 0.988, dot( r, normalize( vec3( -0.34, 0.22, 0.91 ) ) ) ) * 0.8 + smoothstep( 0.90, 1.0, dot( r, normalize( vec3( 0.45, -0.4, 0.8 ) ) ) ) * 0.06;
    return vec3( 0.95, 0.98, 1.0 ) * s * smoothstep( 0.25, 0.6, eyeLid );
  }`;

/** Кожа: рассеянный свет заходит за край тени и там краснеет, блеск — по рисунку (лоб, нос, губы), край подсвечен, как у всей модели. */
function faceMat(map: TexImageSource, relief: TexImageSource, meta: Meta): () => THREE.MeshStandardMaterial {
  const fur = !!meta.coat;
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
  const [skin, bump] = [tex(map, true), tex(relief, false)];
  const e = meta.eye;
  const col = (c: string) => ({ value: new THREE.Color(c) });
  const old = THREE.MathUtils.clamp(e.old ?? 0.3, 0, 1);
  const eyeU = { iris1: col(e.iris ?? '#5a7088'), iris2: col(e.iris2 ?? '#a8bccb'), sclera: col(e.white ?? '#aca095'), pupil: col(e.pupil ?? '#030202'), eyeK: { value: new THREE.Vector4(e.wide ?? 0.36, e.cat ?? 0, Math.max(0, (e.glow ?? 1) - 1) * 1.6, old) } };
  return () => {
    const m = new THREE.MeshStandardMaterial({ map: skin, normalMap: bump, vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.6 });
    const gaze = new THREE.Vector2();
    m.userData.gaze = gaze;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, eyeU, { rimK: CHAR_RIM, gaze: { value: gaze } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aux;\nvarying vec4 vAux;\nvarying vec3 vEyeV;')
        .replace('#include <color_vertex>', '#include <color_vertex>\n// Рот изнутри (низ развёртки) освещён, только пока он открыт\n#ifdef USE_MORPHTARGETS\nif ( abs( aux.w ) < 0.1 && uv.y < 0.04 ) vColor.rgb *= mix( 0.05, 1.0, smoothstep( 0.05, 0.5, morphTargetInfluences[ 2 ] ) );\n#endif')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n#ifdef USE_MORPHTARGETS\nif ( aux.w > 0.01 && aux.w < 0.1 ) objectNormal = normalize( mix( objectNormal, aux.xyz, saturate( morphTargetInfluences[ 0 ] ) ) );\n#endif\nvAux = vec4( aux.w > 0.1 ? mat3( modelViewMatrix ) * aux.xyz : vec3( 0.0 ), aux.w );')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          if ( aux.w < -0.5 ) {
            vEyeV = ( inverse( modelViewMatrix ) * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz - transformed;
            // Яблоко чуть глубже своего места: край века всегда поверх него
            vec4 back = projectionMatrix * ( mvPosition + vec4( normalize( mvPosition.xyz ) * 0.012, 0.0 ) );
            gl_Position.z = back.z / back.w * gl_Position.w;
          } else vEyeV = vec3( 0.0, 0.0, 1.0 );`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float rimK;\nvarying vec4 vAux;\nfloat skinK;\nfloat openK;\nbool isEye;\nbool isHair;\nvec3 hairT;\nfloat hairId;\n${EYE}`)
        .replace(
          '#include <map_fragment>',
          `vec4 skinC = texture2D( map, vMapUv );
          vec3 skinN = texture2D( normalMap, vNormalMapUv ).xyz;
          isEye = vAux.w < -0.5;
          isHair = vAux.w > 0.5;
          skinK = isEye || isHair ? 0.0 : 1.0;
          // В ноздрях и за губами нет ни неба, ни бликов
          openK = skinK > 0.5 ? smoothstep( 0.12, 0.6, vColor.r ) * smoothstep( 0.0, 0.2, skinN.z ) : 1.0;
          hairId = 0.5;
          if ( isEye ) diffuseColor.rgb = eyeColor( vColor, vMapUv.x, vMapUv.y );
          else if ( ! isHair ) diffuseColor.rgb *= skinC.rgb * vColor;
          else diffuseColor.rgb *= max( vColor, vec3( 0.0 ) );`,
        )
        .replace('#include <color_fragment>', '')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = isEye ? eyeRough : isHair ? 0.8 : mix( 1.0, 0.72 - 0.42 * skinN.z, openK );')
        .replace(
          '#include <normal_fragment_maps>',
          `if ( isEye ) normal = eyeN;
          else if ( isHair ) { normal = normalize( vNormal ); hairT = normalize( vAux.xyz ); }
          else {
            vec3 mapN = vec3( skinN.xy * 2.0 - 1.0, 0.0 );
            mapN.z = sqrt( max( 0.05, 1.0 - dot( mapN.xy, mapN.xy ) ) );
            normal = normalize( tbn * mapN );
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 toEye = normalize( vViewPosition );
          float rimF = 1.0 - saturate( dot( normal, toEye ) );
          if ( isEye ) totalEmissiveRadiance += eyeLit + eyeSpark( normal, toEye );
          else totalEmissiveRadiance += ( diffuseColor.rgb * 0.7 + vec3( 0.2, 0.2, 0.22 ) * skinK ) * pow( rimF, 3.0 ) * openK * smoothstep( -0.5, 0.15, normal.y ) * rimK * ( 0.3 + 0.4 * skinK );`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
          // Цветной свет (лава логова) не перекрашивает кожу в чистый красный: глаз привыкает, тон лица остаётся
          if ( skinK > 0.5 ) {
            vec3 e0 = ( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse ) / max( diffuseColor.rgb, vec3( 0.004 ) ) + 1e-4;
            vec3 tint = mix( e0, vec3( dot( e0, vec3( 0.36, 0.47, 0.17 ) ) ), 0.45 ) / e0;
            reflectedLight.directDiffuse *= tint; reflectedLight.indirectDiffuse *= tint;
          }` + '\nreflectedLight.indirectSpecular *= openK; reflectedLight.directSpecular *= openK;\nif ( isEye ) { reflectedLight.indirectSpecular *= eyeLid; reflectedLight.directSpecular *= smoothstep( 0.1, 0.5, eyeLid ); }')
        .replace(
          '#include <lights_physical_pars_fragment>',
          hairBrdf(
            'isHair',
            `float nlRaw = dot( geometryNormal, directLight.direction );
            vec3 wrapW = ${fur ? 'vec3( 0.16, 0.15, 0.14 )' : 'vec3( 0.34, 0.11, 0.05 )'} * skinK;
            vec3 soft = pow( saturate( ( nlRaw + wrapW ) / ( 1.0 + wrapW ) ), 1.0 + wrapW );
            reflectedLight.directDiffuse += soft * directLight.color * BRDF_Lambert( material.diffuseColor );`,
          ),
        );
    };
    m.customProgramCacheKey = () => (fur ? 'real-fur' : 'real-skin');
    return m;
  };
}
