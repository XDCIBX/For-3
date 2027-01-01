import * as THREE from 'three';
import { normalFor, trackTex } from './textures';

/** Дороги и тропинки: ленты поверх земли с мягким рваным краем (остров, открытый мир, поселение). */

/** Медленный «шум» — неровности земли и тона дорог. */
export function noise2(x: number, z: number): number {
  return (Math.sin(x * 0.31 + z * 0.17) + Math.sin(x * 0.13 - z * 0.29 + 1.7) + Math.sin((x + z) * 0.53 + 0.3) * 0.5) / 2.5;
}

/** Материал ленты дороги: цветная фактура, прозрачность по вершинам (рваный край), поверх земли без мерцания. */
export function trackMat(map: THREE.Texture, color: THREE.ColorRepresentation = 0xffffff): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color,
    map,
    normalMap: normalFor(map, 1.6),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    roughness: 0.96,
    metalness: 0,
    envMapIntensity: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  });
  m.normalScale.set(0.75, 0.75);
  return m;
}

/**
 * Лента дороги вдоль кривой: семь вершин поперёк — внутри непрозрачно, к краю плавно в ноль, а ширина и мягкость
 * края «гуляют» вдоль дороги, поэтому край рваный и живой, а не по линейке. u — поперёк, v — вдоль (в метрах / vLen).
 */
export function ribbon(
  curve: THREE.Curve<THREE.Vector3>,
  half: number,
  soft: number,
  mat: THREE.Material,
  o: { vLen: number; uScale?: number; from?: number; to?: number; fadeIn?: number; fadeOut?: number; y?: number; jitter?: number; alpha?: number; /** Во сколько раз шире на расстоянии d от начала. */ wide?: (d: number) => number },
): THREE.Mesh | null {
  const L = curve.getLength();
  const from = Math.max(0, o.from ?? 0);
  const to = Math.min(L, o.to ?? L);
  // Слишком короткая или вырожденная кривая (портал у самого лагеря) — ленты нет
  if (!Number.isFinite(L) || to - from < 0.5) return null;
  const N = Math.max(2, Math.ceil((to - from) / 0.3));
  const jit = o.jitter ?? 1;
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const nrm: number[] = [];
  const idx: number[] = [];
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const W = half + soft;
  const C = 7;
  for (let i = 0; i <= N; i++) {
    const d = from + ((to - from) * i) / N;
    const u = Math.min(1, Math.max(0, d / L));
    curve.getPointAt(u, P);
    curve.getTangentAt(u, T);
    const nx = -T.z;
    const nz = T.x;
    const nl = Math.hypot(nx, nz) || 1;
    const side = (sgn: number) => {
      const e = half * (o.wide?.(d) ?? 1) * (1 + jit * (0.1 * Math.sin(d * 1.1 + sgn * 1.7) + 0.06 * Math.sin(d * 2.9 + sgn * 4.1)));
      const sf = soft * (0.75 + 0.5 * (0.5 + 0.5 * Math.sin(d * 1.7 + sgn * 3)));
      return [e, sf];
    };
    const [eL, sL] = side(-1);
    const [eR, sR] = side(1);
    const offs = [-(eL + sL), -eL, -eL * 0.5, 0, eR * 0.5, eR, eR + sR];
    const al = [0, 1, 1, 1, 1, 1, 0];
    let fade = 1;
    if (o.fadeIn) fade = Math.min(fade, (d - from) / o.fadeIn);
    if (o.fadeOut) fade = Math.min(fade, (to - d) / o.fadeOut);
    fade = Math.max(0, Math.min(1, fade)) * (o.alpha ?? 1);
    const lum = 0.95 + 0.07 * noise2(P.x * 0.6, P.z * 0.6);
    for (let k = 0; k < C; k++) {
      const off = offs[k];
      pos.push(P.x + (nx / nl) * off, o.y ?? 0.02, P.z + (nz / nl) * off);
      col.push(lum, lum, lum, al[k] * fade);
      uv.push((0.5 + off / (2 * W)) * (o.uScale ?? 1), d / o.vLen);
      nrm.push(0, 1, 0);
    }
    if (i > 0) {
      const a = (i - 1) * C;
      const b = i * C;
      for (let k = 0; k < C - 1; k++) idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.renderOrder = -4; // земля — раньше всего прозрачного: иначе дорога закрывает пламя, дым и ореолы над собой
  // Общая склейка статики не должна трогать ленты: у них прозрачность по вершинам
  m.userData.baked = true;
  return m;
}

/** Пятно вытоптанной земли с рваным мягким краем (поляна у костра, дворы хуторов). */
export function dirtPatch(r: number, y: number, color: THREE.ColorRepresentation = 0xffffff): THREE.Mesh {
  const segs = 40;
  const rings = [0, r * 0.55, r * 0.78, r];
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  pos.push(0, y, 0);
  col.push(1, 1, 1, 1);
  uv.push(0, 0);
  for (let k = 1; k < rings.length; k++)
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const rr = rings[k] * (1 + 0.08 * Math.sin(a * 5 + k) + 0.05 * Math.sin(a * 11));
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      pos.push(x, y, z);
      col.push(1, 1, 1, k === rings.length - 1 ? 0 : 1);
      uv.push(x / 5, z / 5);
    }
  for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
  for (let k = 1; k < rings.length - 1; k++)
    for (let j = 0; j < segs; j++) {
      const a = 1 + (k - 1) * segs + j;
      const b = 1 + (k - 1) * segs + ((j + 1) % segs);
      idx.push(a, b, a + segs, b, b + segs, a + segs);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, trackMat(trackTex('plain'), color));
  m.receiveShadow = true;
  m.renderOrder = -4; // земля — раньше всего прозрачного: иначе дорога закрывает пламя, дым и ореолы над собой
  m.userData.baked = true;
  return m;
}
