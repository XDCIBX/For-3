import * as THREE from 'three';
import { DETAIL, seg } from './detail';
import { fine, finest } from './details';
import { block, lathe, plate, tube } from './forge';
import { clipTris } from './garments';
import { smoothNormals } from './anatomy';
import { braidTex, grainTex, leatherTex, metalTex } from './textures';
import { G, part } from './toon';

/**
 * Поклажа и мелочи костюма: сумки, склянки, свитки, книги, ножи, концы ремней, обмотки. Каждая — небольшая группа с началом
 * координат в точке подвеса (верх вещи), лицом к +z: её вешают на пояс или ремень поворотом вокруг y.
 */

type V3 = [number, number, number];
const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  key = `${DETAIL.level}|${key}`;
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
}
const N = { outline: false as const };
const BRASS = { metal: 0.85, rough: 0.32, outline: false as const };

/** Мягкий брусок: скруглённая коробка, набитая содержимым — книзу полнее, бока чуть выпуклые. e — 1 шар, 0 — брусок. */
export function softBox(w: number, h: number, d: number, e = 0.42, sag = 0.16): THREE.BufferGeometry {
  return cached(`soft|${w}|${h}|${d}|${e}|${sag}`, () => {
    const g = new THREE.SphereGeometry(1, seg(18), seg(12));
    const p = g.attributes.position;
    const f = (v: number) => Math.sign(v) * Math.abs(v) ** e;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [f(p.getX(i)), f(p.getY(i)), f(p.getZ(i))];
      const k = 1 + sag * (0.35 - y) * (1 - y * y * 0.4);
      p.setXYZ(i, (x * w * k) / 2, (y * h) / 2, (z * d * k) / 2);
    }
    smoothNormals(g);
    return g;
  });
}

/** Поясная сумка: набитый мешочек, клапан внахлёст с кантом, ремешок с пряжкой. */
export function pouch(w: number, h: number, d: number, col: number, metal = 0xc8a24a): THREE.Group {
  const g = new THREE.Group();
  const lt = grainTex();
  const dark = new THREE.Color(col).multiplyScalar(0.72).getHex();
  const body = softBox(w, h, d);
  g.add(part(body, col, { pos: [0, -h * 0.5, 0], map: lt, rough: 0.62, ...N }));
  const flap = clipTris(`flap|${w}|${h}|${d}`, softBox(w * 1.1, h * 1.04, d * 1.14, 0.42, 0.1), (x, y, z) => y > (z > 0 ? -h * 0.1 + (x / w) ** 2 * h * 0.62 : h * 0.12));
  g.add(part(flap, dark, { pos: [0, -h * 0.48, 0], map: lt, rough: 0.55, side: THREE.DoubleSide, ...N }));
  if (fine()) {
    const rim: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8 - 0.5;
      rim.push([u * w * 1.06, -h * 0.58 + u * u * h * 0.62, d * 0.57 * (1 - Math.abs(u * 2) ** 5 * 0.32)]);
    }
    g.add(part(tube(`flaprim|${w}|${h}|${d}`, rim, 0.0055, 0.0055, 5, 14), 0xc79a63, { rough: 0.7, ...N }));
    g.add(part(block(w * 0.2, h * 0.42, 0.012, 0.003), dark, { pos: [0, -h * 0.58, d * 0.585], map: leatherTex(), ...N }));
    g.add(part(plate(`pchbk|${w}`, [[-w * 0.15, -w * 0.13], [w * 0.15, -w * 0.13], [w * 0.15, w * 0.13], [-w * 0.15, w * 0.13]], 0.01, 0.003, [[[-w * 0.09, -w * 0.075], [w * 0.09, -w * 0.075], [w * 0.09, w * 0.075], [-w * 0.09, w * 0.075]]]), metal, { pos: [0, -h * 0.6, d * 0.6], ...BRASS }));
  } else g.add(part(G.sphere(w * 0.12, 6, 5), metal, { pos: [0, -h * 0.58, d * 0.56], ...BRASS }));
  return g;
}

/** Склянка с зельем: стекло, светящаяся жидкость, пробка и бечёвка на горле. kind — круглая, гранёная, вытянутая. */
export function flask(k: number, liquid: number, kind: 'round' | 'tall' | 'cone' = 'round'): THREE.Group {
  const g = new THREE.Group();
  const P = {
    round: [[0.006, -0.118], [0.03, -0.114], [0.045, -0.092], [0.046, -0.07], [0.034, -0.048], [0.016, -0.034], [0.014, -0.012], [0.019, -0.008], [0.019, 0]],
    tall: [[0.006, -0.128], [0.026, -0.126], [0.03, -0.116], [0.03, -0.056], [0.024, -0.042], [0.013, -0.032], [0.012, -0.012], [0.017, -0.008], [0.017, 0]],
    cone: [[0.006, -0.112], [0.046, -0.11], [0.05, -0.1], [0.034, -0.062], [0.016, -0.034], [0.013, -0.012], [0.018, -0.008], [0.018, 0]],
  }[kind].map(([r, y]) => [r * k, y * k] as [number, number]);
  g.add(part(lathe(`flask|${kind}|${k}`, P, 14), liquid, { emissive: liquid, emissiveIntensity: 0.32, rough: 0.08, metal: 0.1, ...N }));
  // Стекло над жидкостью светлее, блик-полоса сбоку
  g.add(part(lathe(`flaskneck|${kind}|${k}`, P.slice(-4).map(([r, y]) => [r + 0.0012, y] as [number, number]), 12), 0xcfe4ea, { rough: 0.1, metal: 0.2, ...N }));
  g.add(part(G.cyl(0.012 * k, 0.0105 * k, 0.022 * k, 9), 0x9a7148, { pos: [0, 0.006 * k, 0], rough: 0.9, ...N }));
  g.add(part(G.torus(0.0155 * k, 0.0035 * k, Math.PI * 2, 5, 12), 0xd8c08a, { pos: [0, -0.02 * k, 0], rot: [Math.PI / 2, 0, 0], ...N }));
  if (fine()) g.add(part(G.box(0.022 * k, 0.028 * k, 0.003), 0xe8dcc0, { pos: [0, -0.082 * k, kind === 'tall' ? 0.031 * k : 0.046 * k], rough: 0.9, ...N }));
  return g;
}

/** Свиток поперёк: пергамент рулоном, лента и сургучная печать. */
export function scroll(len: number, r: number, ribbon: number): THREE.Group {
  const g = new THREE.Group();
  const PAR = 0xe6d6b0;
  g.add(part(G.cyl(r, r, len, 14), PAR, { rot: [0, 0, Math.PI / 2], rough: 0.9, ...N }));
  for (const s of [-1, 1]) {
    // Край листа завит: внутри темнее, виден виток
    g.add(part(G.cyl(r * 0.99, r * 0.99, 0.004, 14), 0xb99c68, { pos: [s * (len / 2 + 0.001), 0, 0], rot: [0, 0, Math.PI / 2], ...N }));
    if (fine()) g.add(part(G.torus(r * 0.55, r * 0.12, Math.PI * 1.7, 4, 14), PAR, { pos: [s * (len / 2 + 0.003), 0, 0], rot: [0, Math.PI / 2, 0], ...N }));
  }
  g.add(part(G.cyl(r * 1.08, r * 1.08, len * 0.12, 14), ribbon, { rot: [0, 0, Math.PI / 2], rough: 0.6, ...N }));
  g.add(part(lathe(`seal|${r}`, [[0.0, 0.008], [r * 0.4, 0.008], [r * 0.52, 0.004], [r * 0.6, 0]], 10), 0xa82a24, { pos: [0, 0, r * 1.05], rot: [Math.PI / 2, 0, 0], rough: 0.4, ...N }));
  return g;
}

/** Книга в кожаном переплёте: корешок с бинтами, латунные уголки, застёжка и камень на крышке. */
export function tome(w: number, h: number, t: number, col: number, gemCol = 0x7ee6ff): THREE.Group {
  const g = new THREE.Group();
  g.add(part(block(w * 0.94, h * 0.95, t * 0.72, 0.004), 0xe4d5b2, { pos: [w * 0.02, -h / 2, 0], rough: 0.95, ...N }));
  for (const s of [-1, 1]) g.add(part(block(w, h, t * 0.16, 0.005), col, { pos: [0, -h / 2, s * t * 0.43], map: grainTex(), rough: 0.55, ...N }));
  g.add(part(softBox(t * 0.5, h, t * 1.02, 0.6, 0), col, { pos: [-w / 2, -h / 2, 0], map: grainTex(), rough: 0.55, ...N }));
  if (fine()) {
    for (const y of [0.2, 0.5, 0.8]) g.add(part(softBox(t * 0.58, h * 0.05, t * 1.1, 0.6, 0), 0xc8a24a, { pos: [-w / 2, -h * y, 0], ...BRASS }));
    for (const [x, y] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const)
      g.add(part(plate(`tomecorner|${w}|${x}|${y}`, y ? [[0, 0], [-x * w * 0.24, 0], [0, h * 0.18]] : [[0, 0], [-x * w * 0.24, 0], [0, -h * 0.18]], 0.006, 0.002), 0xd8b050, { pos: [x * w * 0.49, y ? -h : 0, t * 0.52], ...BRASS }));
    g.add(part(block(w * 0.3, h * 0.12, 0.012, 0.003), 0xc8a24a, { pos: [w * 0.4, -h * 0.5, t * 0.5], ...BRASS }));
  }
  g.add(part(lathe(`tomeboss|${w}`, [[0, 0.01], [w * 0.13, 0.008], [w * 0.17, 0]], 12), 0xd8b050, { pos: [0, -h * 0.5, t * 0.5], rot: [Math.PI / 2, 0, 0], ...BRASS }));
  g.add(part(G.sphere(w * 0.09, 8, 6), gemCol, { pos: [0, -h * 0.5, t * 0.58], emissive: gemCol, emissiveIntensity: 0.5, rough: 0.15, ...N }));
  return g;
}

/** Нож в ножнах: кожа с прошивкой, латунные устье и наконечник, рукоять с навершием. */
export function sheathKnife(len: number, col: number, metal: number, grip = 0x4a2e1a): THREE.Group {
  const g = new THREE.Group();
  const M = { metal: 0.85, rough: 0.3, map: metalTex(), outline: false as const };
  g.add(part(lathe(`kn|${len}`, [[0, -len], [0.014, -len * 0.92], [0.022, -len * 0.55], [0.026, -0.01], [0.024, 0]], 10), col, { scale: [1, 1, 0.5], map: leatherTex(), rough: 0.6, ...N }));
  g.add(part(lathe(`kntip|${len}`, [[0, -len * 1.03], [0.0165, -len * 0.92], [0.0205, -len * 0.76]], 10), metal, { scale: [1, 1, 0.54], ...M }));
  g.add(part(lathe('knmouth', [[0.027, -0.03], [0.029, -0.026], [0.029, -0.002], [0.026, 0.002]], 10), metal, { scale: [1, 1, 0.56], ...M }));
  g.add(part(block(0.078, 0.013, 0.02, 0.004), metal, { pos: [0, 0.01, 0], ...M }));
  g.add(part(lathe('kngrip', [[0.011, 0.014], [0.0145, 0.035], [0.012, 0.06], [0.014, 0.082]], 10), grip, { map: leatherTex(), rough: 0.7, ...N }));
  g.add(part(lathe('knpommel', [[0.01, 0.08], [0.0185, 0.086], [0.019, 0.096], [0.01, 0.106], [0, 0.108]], 10), metal, M));
  return g;
}

/** Свободный конец ремня: свисает от пряжки, чуть изгибается, на конце — оковка, посередине дырочки. */
export function strapEnd(len: number, w: number, col: number, metal: number): THREE.Group {
  const g = new THREE.Group();
  const geo = cached(`strapend|${len}|${w}`, () => {
    const b = new THREE.BoxGeometry(w, len, 0.012, 2, 8, 1);
    const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = 0.5 - p.getY(i) / len;
      p.setXYZ(i, p.getX(i) + Math.sin(t * 3.2) * len * 0.05, -t * len, p.getZ(i) + 0.03 * Math.sin(t * Math.PI * 0.8) + 0.012 * t);
    }
    b.computeVertexNormals();
    return b;
  });
  g.add(part(geo, col, { map: leatherTex(), rough: 0.6, ...N }));
  const e: V3 = [Math.sin(3.2) * len * 0.05, -len, 0.03 * Math.sin(Math.PI * 0.8) + 0.012];
  g.add(part(plate(`strapcap|${w}`, [[-w * 0.56, 0.024], [w * 0.56, 0.024], [w * 0.56, -0.016], [0, -0.042], [-w * 0.56, -0.016]], 0.02, 0.004), metal, { pos: e, ...BRASS }));
  if (fine()) for (let i = 1; i < 4; i++) g.add(part(G.sphere(w * 0.09, 6, 4), 0x1a100a, { pos: [Math.sin(i * 0.2 * 3.2) * len * 0.05, -len * i * 0.2, 0.03 * Math.sin(i * 0.2 * Math.PI * 0.8) + 0.0075], scale: [1, 1, 0.4], ...N }));
  return g;
}

/**
 * Обмотка: полоса ткани или кожи по спирали внахлёст вокруг конечности (ось — y). rad(y) — радиус тела на высоте, w — ширина
 * полосы, витки ложатся один на другой: верхний край полосы утоплен под предыдущий виток.
 */
export function wrapStrip(key: string, rad: (y: number) => number, y0: number, y1: number, turns: number, w: number, thick = 0.009, dir = 1): THREE.BufferGeometry {
  return cached(`wrapstrip|${key}|${y0}|${y1}|${turns}|${w}|${thick}|${dir}`, () => {
    const m = Math.round(turns * (fine() ? 20 : 10));
    const nv = 4;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= m; i++) {
      const t = i / m;
      const a = t * turns * Math.PI * 2 * dir;
      const yc = y0 + (y1 - y0) * t + 0.004 * Math.sin(a * 2 + 1);
      for (let j = 0; j <= nv; j++) {
        const v = j / nv;
        const y = yc + (0.5 - v) * w;
        // Нижний край лежит сверху и чуть отогнут, верхний прижат к телу
        const r = rad(y) + thick * (0.15 + 0.95 * v) + (v === 1 ? -thick * 0.75 : 0) + 0.0015 * Math.sin(a * 5 + v * 4);
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
        uv.push(t * turns * 1.6, v * 0.5);
      }
    }
    const W = nv + 1;
    for (let i = 0; i < m; i++)
      for (let j = 0; j < nv; j++) {
        const q = i * W + j;
        if (dir > 0) idx.push(q, q + 1, q + W, q + W, q + 1, q + W + 1);
        else idx.push(q, q + W, q + 1, q + 1, q + W, q + W + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Рог для пороха: изогнутый, с латунными оковками и пробкой, на шнуре. */
export function powderHorn(k: number): THREE.Group {
  const g = new THREE.Group();
  g.add(part(tube(`phorn|${k}`, [[-0.09 * k, 0, 0], [-0.03 * k, -0.045 * k, 0.005], [0.05 * k, -0.045 * k, 0.005], [0.11 * k, 0.01 * k, 0]], 0.04 * k, 0.012 * k, 10, 18), 0xd8c49a, { rough: 0.45, ...N }));
  g.add(part(lathe(`phcap|${k}`, [[0, 0.02 * k], [0.03 * k, 0.018 * k], [0.043 * k, 0.004 * k], [0.043 * k, -0.018 * k], [0.039 * k, -0.02 * k]], 12), 0xb8863a, { pos: [-0.092 * k, 0.006 * k, 0], rot: [0, 0, 0.95], ...BRASS }));
  g.add(part(G.cyl(0.013 * k, 0.017 * k, 0.03 * k, 8), 0xb8863a, { pos: [0.115 * k, 0.018 * k, 0], rot: [0, 0, -0.75], ...BRASS }));
  g.add(part(tube(`phcord|${k}`, [[-0.075 * k, 0.03 * k, 0], [-0.03 * k, 0.09 * k, -0.01], [0.04 * k, 0.09 * k, -0.01], [0.1 * k, 0.03 * k, 0]], 0.005 * k, 0.005 * k, 5, 14), 0x4a2e1a, N));
  return g;
}

/** Кайма-тесьма: материал вышитой полосы (золото, серебро, шёлк). */
export const braid = () => ({ metal: 0.55, rough: 0.42, outline: false as const, map: braidTex() });

/** Светящийся камешек без склейки по цвету (вместе с телом, без вращения). */
export const bead = (r: number, col: number, pos: V3, glow = 0.7) => part(G.sphere(r, 9, 7), col, { pos, emissive: col, emissiveIntensity: glow, rough: 0.2, ...N });

/** Витая верёвка вдоль кривой: три пряди оплетают друг друга. */
export function rope(key: string, pts: V3[], r: number, twists: number): THREE.BufferGeometry {
  return cached(`rope|${key}|${r}|${twists}`, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const len = curve.getLength();
    const n = Math.min(260, Math.max(8, Math.round(twists * (finest() ? 7 : fine() ? 5 : 4))));
    const m = finest() ? 6 : fine() ? 5 : 4;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let s = 0; s < 3; s++) {
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        curve.getPointAt(k, c);
        curve.getTangentAt(k, t);
        u.crossVectors(Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up, t).normalize();
        v.crossVectors(t, u);
        const a = k * twists * Math.PI * 2 + (s / 3) * Math.PI * 2;
        const ox = Math.cos(a) * r * 0.5, oy = Math.sin(a) * r * 0.5;
        for (let j = 0; j < m; j++) {
          const w = (j / m) * Math.PI * 2;
          const x = ox + Math.cos(w) * r * 0.56, y = oy + Math.sin(w) * r * 0.56;
          pos.push(c.x + u.x * x + v.x * y, c.y + u.y * x + v.y * y, c.z + u.z * x + v.z * y);
          const q = 0.62 + 0.38 * Math.min(1, Math.max(0, (Math.hypot(x, y) / r - 0.35) * 1.7));
          col.push(q, q, q * 0.97);
        }
      }
      const b = s * (n + 1) * m;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const q = b + i * m + j, q1 = b + i * m + ((j + 1) % m);
          idx.push(q, q1, q + m, q1, q1 + m, q + m);
        }
    }
    void len;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.userData.tinted = true;
    return g;
  });
}

/** Кисть на конце шнура: узел-бусина и бахрома. */
export function tassel(len: number, col: number, knot = col): THREE.Group {
  const g = new THREE.Group();
  g.add(part(lathe(`tasselknot|${len}`, [[0, 0.012], [0.014, 0.008], [0.019, -0.006], [0.015, -0.02], [0.017, -0.024], [0.016, -0.032]], 10), knot, N));
  const n = fine() ? 12 : 5;
  const geo = cached(`tassel|${len}|${n}`, () => {
    const l = new THREE.CylinderGeometry(0.014, 0.034, len, n * 2, 3, true);
    const p = l.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const t = 0.5 - p.getY(i) / len;
      const k = 1 + 0.32 * Math.cos(a * n) * t;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) - 0.03 - len / 2 + 0.012 * Math.sin(a * 3) * t, p.getZ(i) * k);
    }
    l.computeVertexNormals();
    return l;
  });
  g.add(part(geo, col, { side: THREE.DoubleSide, rough: 0.9, ...N }));
  return g;
}
