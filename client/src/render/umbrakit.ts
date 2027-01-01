import * as THREE from 'three';
import type { ZoneSnap } from '@game/shared';
import { SHAPE, flow, quadGeo, type FlowMesh, type PalId } from './flow';
import { flatGeo, texMat } from './fxkit';
import { form, painted, type Daub } from './lookkit';
import type { Particles } from './particles';
import type { V3 } from './sculpt';
import { edgeTex } from './sigils';
import { G, toon } from './toon';

/** Общие заготовки умений Тени: ножи, пачки одинаковых деталей, луч и нить, чернильные лужи и клубы (umbrafx.ts, nightcat.ts, midnight.ts). */

export const R = Math.random;
export const TAU = Math.PI * 2;
export const pick = <T>(a: readonly T[]): T => a[(R() * a.length) | 0];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };

export const SILVER = 0xc4d0ff;
export const MUSTARD = 0xe0a72e;

// ================================================================ ножи

/** Метательный нож: листовидный клинок остриём к +z, обмотка, кольцо под нитку. Длина около 1. */
export const knifeGeo = () =>
  form('umKnife', () => {
    const blade = new THREE.BufferGeometry();
    // Ромб в сечении: дол посередине, две заточки
    const rows: [number, number, number][] = [[0, 0.04, 0.022], [0.1, 0.085, 0.026], [0.32, 0.105, 0.022], [0.52, 0.06, 0.016], [0.68, 0, 0]];
    const pos: number[] = [];
    const quad = (a: V3, b: V3, c: V3, d: V3) => pos.push(...a, ...b, ...c, ...b, ...d, ...c);
    for (let i = 0; i < rows.length - 1; i++) {
      const [[z0, w0, h0], [z1, w1, h1]] = [rows[i], rows[i + 1]];
      for (const s of [1, -1]) for (const q of [1, -1]) {
        const p: V3[] = [[0, h0 * q, z0], [w0 * s, 0, z0], [0, h1 * q, z1], [w1 * s, 0, z1]];
        if (s * q > 0) quad(p[0], p[2], p[1], p[3]);
        else quad(p[0], p[1], p[2], p[3]);
      }
    }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    blade.computeVertexNormals();
    const l: Daub[] = [[blade, 0xdfe6ff], [G.box(0.19, 0.04, 0.035), 0x3b3d5c, [0, 0, -0.005]], [G.cyl(0.027, 0.032, 0.24, 8), 0x2a2432, [0, 0, -0.13], [Math.PI / 2, 0, 0]]];
    for (let i = 0; i < 3; i++) l.push([G.torus(0.032, 0.008, TAU, 5, 10), MUSTARD, [0, 0, -0.06 - i * 0.06]]);
    l.push([G.torus(0.042, 0.012, TAU, 6, 14), 0xaab4d8, [0, 0, -0.285], [Math.PI / 2, 0, 0]]);
    const g = painted(l);
    blade.dispose();
    return g;
  });
export const knifeMat = () => toon(0xffffff, { vertexColors: true, metal: 0.55, rough: 0.28, emissive: 0x5a66a8, emissiveIntensity: 0.55 });

/** Хвост света за клинком: пачкой, по одной ленте на нож. */
export const M4 = new THREE.Matrix4();
export const Q = new THREE.Quaternion();
export const V = new THREE.Vector3();
export const S3 = new THREE.Vector3();
export const EU = new THREE.Euler(0, 0, 0, 'YXZ');
export const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx) => m.setMatrixAt(i, M4.compose(V.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz)), S3.set(sx, sy, sz)));
export const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => {
  const o = new THREE.InstancedMesh(g, m, n);
  o.frustumCulled = false;
  for (let i = 0; i < n; i++) put(o, i, 0, -50, 0, 0, 0, 0, 0.001);
  return o;
};
let beam: THREE.CanvasTexture | null = null;
/** Луч вдоль ленты: к голове яркий, к хвосту тает, края мягкие. */
export function beamTex(): THREE.CanvasTexture {
  if (beam) return beam;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const g = c.getContext('2d')!;
  const im = g.createImageData(32, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
    const u = Math.abs((x + 0.5) / 16 - 1), v = 1 - y / 127;
    const a = Math.pow(1 - u, 1.7) * Math.pow(v, 1.5) * smooth(y / 6 + 0.2);
    im.data.set([255, 255, 255, Math.round(255 * clamp01(a))], (y * 32 + x) * 4);
  }
  g.putImageData(im, 0, 0);
  beam = new THREE.CanvasTexture(c);
  beam.colorSpace = THREE.SRGBColorSpace;
  beam.name = 'umBeam';
  return beam;
}
export const eyeGeo = () =>
  form('umEye', () => {
    const s = new THREE.Shape();
    s.moveTo(-0.021, -0.003);
    s.quadraticCurveTo(0, 0.022, 0.021, 0.004);
    s.quadraticCurveTo(0.004, -0.02, -0.021, -0.003);
    const slit = new THREE.Path();
    slit.moveTo(0, 0.0105);
    slit.quadraticCurveTo(0.0045, 0, 0.001, -0.0105);
    slit.quadraticCurveTo(-0.0045, 0, 0, 0.0105);
    s.holes.push(slit);
    return new THREE.ShapeGeometry(s, 8);
  });

// ================================================================ общие слои

export const border = (color: number, r: number) => {
  const m = new THREE.Mesh(flatGeo, texMat(edgeTex(), color, 0, false));
  m.position.y = 0.08;
  m.scale.setScalar(r);
  m.renderOrder = 2;
  return m;
};
/** Чернильный водоворот на земле. */
export const pool = (pal: PalId | readonly [number, number, number], r: number, y = 0.06, o: { arms?: number; heat?: number } = {}): FlowMesh => {
  const m = flow(flatGeo, { shape: SHAPE.vortex, pal, rep: [3, 1.2], flow: [0.05, 0.45], chan: [0.55, 0.45, 0, 0.1], soft: 0.3, add: pal === 'ink' ? 0.35 : 0.5, a: o.arms ?? 3, b: 0.45, heat: o.heat ?? 0.7, erode: 0.14, op: 0 });
  m.position.y = y;
  m.scale.setScalar(r);
  return m;
};
/** Клуб тени лицом к камере. */
export const cloud = (r: number, erode = 0.2): FlowMesh => {
  const m = flow(quadGeo, { shape: SHAPE.puff, pal: 'ink', rep: [0.8, 0.8], flow: [0.05, 0.28], chan: [0.7, 0.3, 0, 0], soft: 0.3, add: 0.3, a: 0.16, erode, warp: 0.35, op: 0 });
  m.scale.setScalar(r);
  return m;
};
/** Клочья тени и редкие лунные искры. */
export function wisps(fx: Particles, x: number, y: number, z: number, n: number, r: number, o: { up?: number; out?: number; size?: number } = {}) {
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, d = Math.sqrt(R()) * r;
    const sp = (o.out ?? 1.2) * (0.4 + R());
    fx.puff({ shape: 'smoke', x: x + Math.sin(a) * d, y: y + R() * 0.4, z: z + Math.cos(a) * d, vx: Math.sin(a) * sp, vy: (o.up ?? 1.1) * (0.4 + R()), vz: Math.cos(a) * sp, life: 0.55 + R() * 0.5, size: (o.size ?? 0.5) * (0.7 + R() * 0.6), grow: 0.7, color: pick([0x12121f, 0x1e1f36, 0x2b2d4c]), alpha: 0.7, drag: 2.2, spin: (R() - 0.5) * 3, rot: R() * 6 });
    if (R() < 0.35) fx.glow({ shape: 'spark', x: x + Math.sin(a) * d, y: y + R() * 0.5, z: z + Math.cos(a) * d, vx: Math.sin(a) * sp * 1.6, vy: 1 + R() * 2, vz: Math.cos(a) * sp * 1.6, life: 0.4 + R() * 0.3, size: 0.13, color: SILVER, gravity: 3, drag: 1.5 });
  }
}

export interface FxZone { fade?: number; update(dt: number, t: number, z: ZoneSnap, fx: Particles, life: number): void; dispose?(): void }
export type Rate = (dt: number, n: number, f: () => void) => void;

let bar: THREE.CanvasTexture | null = null;
/** Мягкая полоса: тонкая нить с ореолом, вдоль — ровная. */
export function softBar(): THREE.CanvasTexture {
  if (bar) return bar;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 4;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 32, 0);
  for (const [k, a] of [[0, 0], [0.3, 0.16], [0.42, 1], [0.58, 1], [0.7, 0.16], [1, 0]]) gr.addColorStop(k, `rgba(255,255,255,${a})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 4);
  bar = new THREE.CanvasTexture(c);
  bar.colorSpace = THREE.SRGBColorSpace;
  bar.name = 'umBar';
  return bar;
}
