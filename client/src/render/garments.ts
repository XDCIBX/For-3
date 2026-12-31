import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { faceOut, smoothNormals } from './anatomy';
import { noise3 } from './sculpt';
import { DETAIL, seg } from './detail';
import { memo } from './pace';

/**
 * Формы одежды и мелкой анатомии героев: рукава и штанины со складками, сапоги, брови, губы, пряди,
 * перья, шерсть клочьями. Всё кэшируется по параметрам и уровню детализации.
 */

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return memo(cache, `${DETAIL.level}|${key}`, make);
}

/** Детерминированный шум 0..1 по целому зерну. */
function hash(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export interface ClothOpts {
  /** Сила складок (доля радиуса). */
  amp?: number;
  /** Число поперечных складок-«гармошек». */
  folds?: number;
  /** Где складки гуще: 0 — у верхнего сустава, 1 — у нижнего (локоть, колено, манжета). */
  bunch?: number;
  /** Зерно — у левой и правой руки складки разные. */
  seed?: number;
  /** Манжета: валик и лёгкий раструб у нижнего края. */
  cuff?: number;
  /** Мышечный рельеф, как у limb(). */
  bulge?: number;
}

/**
 * Рукав или штанина: сужающаяся трубка со скруглёнными концами, поперечными складками-гармошкой (с наклоном,
 * не параллельные) и мягкими продольными складками. y = 0 — сустав, вниз до −len.
 */
export function clothLimb(rTop: number, rBot: number, len: number, o: ClothOpts = {}): THREE.BufferGeometry {
  const { amp = 0.07, folds = 4, bunch = 0.7, seed = 1, cuff = 0, bulge = 0.08 } = o;
  const radial = seg(14);
  return cached(`cloth|${rTop}|${rBot}|${len}|${amp}|${folds}|${bunch}|${seed}|${cuff}|${bulge}|${radial}`, () => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.sin(a) * rTop, Math.cos(a) * rTop * 0.7));
    }
    const n = DETAIL.level >= 2 ? 26 : 12;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const r = THREE.MathUtils.lerp(rTop, rBot, t) * (1 + bulge * Math.sin(Math.min(1, t * 1.5) * Math.PI));
      pts.push(new THREE.Vector2(r, -len * t));
    }
    for (let i = 0; i <= 4; i++) {
      const a = (i / 4) * (Math.PI / 2);
      pts.push(new THREE.Vector2(Math.cos(a) * rBot, -len - Math.sin(a) * rBot * 0.7));
    }
    pts[pts.length - 1].x = 0;
    const g = new THREE.LatheGeometry(pts, radial);
    if (DETAIL.level >= 2) {
      // Складки: гребни поперёк с наклоном по окружности, гуще у сустава bunch
      const ridges: { t: number; w: number; tilt: number; ph: number; k: number }[] = [];
      for (let i = 0; i < folds; i++) {
        const u = (i + 0.5 + (hash(seed * 31 + i) - 0.5) * 0.6) / folds;
        // Сгущаем к bunch
        const t = THREE.MathUtils.lerp(u, bunch + (u - 0.5) * 0.45, 0.55);
        ridges.push({ t: Math.min(0.94, Math.max(0.06, t)), w: 0.035 + hash(seed * 7 + i) * 0.03, tilt: 0.04 + hash(seed * 13 + i) * 0.06, ph: hash(seed * 17 + i) * Math.PI * 2, k: 0.6 + hash(seed * 19 + i) * 0.6 });
      }
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const t = -y / len;
        if (t <= 0.02 || t >= 1.0) continue;
        const a = Math.atan2(x, z);
        let d = 0;
        for (const rg of ridges) {
          // Складка обходит рукав не целиком: сильнее спереди-сбоку, слабее сзади
          const tt = t - rg.t - rg.tilt * Math.sin(a + rg.ph);
          d += rg.k * Math.exp(-((tt / rg.w) ** 2)) * (0.55 + 0.45 * Math.sin(a * 2 + rg.ph));
        }
        // Продольные мягкие складки к низу
        d += 0.25 * Math.sin(a * 3 + seed) * t * t;
        // Манжета: валик у края
        if (cuff) d += cuff * Math.exp(-(((t - 0.93) / 0.03) ** 2));
        const k = 1 + d * amp;
        p.setX(i, x * k);
        p.setZ(i, z * k);
      }
    }
    return faceOut(g);
  });
}

/** Подошва по контуру стопы с округлым носком. grow — рант шире верха, h — толщина. */
export function soleGeo(size = 1, o: { toe?: number; pointy?: number; grow?: number; h?: number; y?: number; len?: number } = {}): THREE.BufferGeometry {
  const { toe = 1, pointy = 0, grow = 0, h = 0.022, y = -0.078, len = 0.2 } = o;
  return cached(`sole2|${size}|${toe}|${pointy}|${grow}|${h}|${y}|${len}`, () => {
    const s = size;
    const sh = new THREE.Shape();
    const L0 = -(len < 0.2 ? 0.062 : 0.085) * s - grow * s, L1 = (len + pointy * 0.04) * s * toe + grow * s, W = (0.062 + grow) * s;
    // Пятка — полукруг по заднику, дальше к плюсне подошва чуть шире
    const R = -L0 + 0.012 * s;
    sh.moveTo(-R, -0.002 * s);
    sh.absarc(0, -0.002 * s, R, Math.PI, Math.PI * 2, false);
    sh.quadraticCurveTo(W * 0.98, L1 * 0.25, W, L1 * 0.45);
    sh.quadraticCurveTo(W * 1.02, L1 * 0.88, pointy ? W * 0.2 : W * 0.46, L1);
    sh.quadraticCurveTo(0, L1 + (pointy ? 0.03 : 0.012) * s, pointy ? -W * 0.2 : -W * 0.46, L1);
    sh.quadraticCurveTo(-W * 1.02, L1 * 0.88, -W, L1 * 0.45);
    sh.quadraticCurveTo(-W * 0.98, L1 * 0.25, -R, -0.002 * s);
    const g = new THREE.ExtrudeGeometry(sh, { depth: h * s, bevelEnabled: true, bevelThickness: 0.004 * s, bevelSize: 0.004 * s, bevelSegments: 1, curveSegments: DETAIL.level >= 2 ? 8 : 4 });
    g.rotateX(Math.PI / 2).translate(0, y * s, 0);
    return g;
  });
}

/** Точка верха башмака: a — вокруг (0 — подъём, ±π/2 — бока), z — вдоль стопы, off — отступ. */
export function vampPoint(s: number, a: number, z: number, off: number, toe = 1, pointy = 0): [number, number, number] {
  const r = 0.075 * s;
  const zz = z - 0.03 * s;
  const f = Math.min(0.999, Math.abs(zz) / (r * (zz >= 0 ? (2.1 + pointy * 0.6) * toe : 1.05)));
  const fz = zz >= 0 ? f : 0;
  // Носок округлый и тупой, острый — у pointy; к самому краю отступ сходит на нет
  const R = r * Math.sqrt(1 - Math.pow(f, zz >= 0 && !pointy ? 2.9 : 2));
  off *= Math.min(1, Math.sqrt((1 - f) * 9));
  return [Math.sin(a) * (R * (1 - 0.12 * fz * fz - pointy * 0.25 * fz * fz) + off), Math.max(-0.078 * s, Math.cos(a) * (R * (1 - 0.35 * fz) + off) - 0.035 * s), z];
}

/** Полоса поперёк стопы по форме башмака (лама сабатона, ремешок, накладной носок): от z0 к z1, отступ растёт к носку. */
export function vampBand(s: number, z0: number, z1: number, o0: number, o1: number, o: { toe?: number; pointy?: number; arc?: number; nv?: number; rep?: [number, number] } = {}): THREE.BufferGeometry {
  const { toe = 1, pointy = 0, arc = 1.95, nv = 3, rep = [1, 1] } = o;
  return cached(`vband2|${s}|${z0}|${z1}|${o0}|${o1}|${toe}|${pointy}|${arc}|${nv}`, () => {
    const nu = DETAIL.level >= 2 ? 16 : 8;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const v = j / nv;
        pos.push(...vampPoint(s, (i / nu - 0.5) * 2 * arc, z0 + (z1 - z0) * v, o0 + (o1 - o0) * v, toe, pointy));
        uv.push((i / nu) * rep[0], v * rep[1]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
      }
    // Самый кончик носка закрыт: иначе на нём остаётся дырочка
    if (z1 >= (0.03 + 0.075 * (2.1 + pointy * 0.6) * toe) * s * 0.99) {
      const c = pos.length / 3;
      const last = nv * (nu + 1);
      let y = 0;
      for (let i = 0; i <= nu; i++) y += pos[(last + i) * 3 + 1] / (nu + 1);
      pos.push(0, y, z1 + 0.0015 * s);
      uv.push(0.5 * rep[0], rep[1]);
      for (let i = 0; i < nu; i++) idx.push(last + i, c, last + i + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}

/**
 * Сапог от лодыжки (y = 0): верх по колодке со складками на сгибе, накладной носок и задник, рант, подошва по стопе и
 * каблук. Одна форма, цвета частей — в вершинах (подошва темнее, рант светлее верха).
 */
export function bootGeo(size = 1, o: { toe?: number; heel?: boolean; pointy?: number } = {}): THREE.BufferGeometry {
  const { toe = 1, heel = true, pointy = 0 } = o;
  return cached(`boot5|${size}|${toe}|${heel}|${pointy}`, () => {
    const s = size;
    const hi = DETAIL.level >= 2;
    const parts: THREE.BufferGeometry[] = [];
    const push = (src: THREE.BufferGeometry, k: number, warm = 1) => {
      let g = src.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3);
      const old = g.attributes.color as THREE.BufferAttribute | undefined;
      for (let i = 0; i < n; i++) {
        const q = old ? old.getX(i) : 1;
        col[i * 3] = k * q * warm;
        col[i * 3 + 1] = k * q;
        col[i * 3 + 2] = k * q;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
      if (g.index) g = g.toNonIndexed();
      parts.push(g);
    };
    const sh = { toe, pointy };
    const tip = (0.03 + 0.075 * (2.1 + pointy * 0.6) * toe) * s * 0.999;
    // Верх: складки поперёк подъёма там, где стопа сгибается
    const up = vampBand(s, -0.047 * s, tip, 0.003, 0.003, { ...sh, arc: Math.PI, nv: hi ? 20 : 7, rep: [1.4, 1.6] }).clone();
    if (hi) {
      const p = up.attributes.position;
      const c: number[] = [];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const f = Math.exp(-(((z - 0.075 * s) / (0.035 * s)) ** 2)) * Math.max(0, Math.min(1, (y + 0.055 * s) / (0.04 * s)));
        const w = Math.sin((z / s) * 330 + (x / s) * 22);
        p.setY(i, y + w * 0.0024 * s * f);
        const q = 1 - 0.28 * f * Math.max(0, -w);
        c.push(q, q, q);
      }
      up.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      smoothNormals(up);
    }
    push(up, 1);
    push(new THREE.CylinderGeometry(0.0715 * s, 0.081 * s, 0.1 * s, seg(16), 1, true).translate(0, 0, -0.004 * s), 1);
    if (hi) {
      // Накладной носок, задник и полоса шва между ними
      push(vampBand(s, 0.118 * s, tip, 0.0075, 0.005, { ...sh, arc: 2.25, nv: 6 }), 0.84);
      push(vampBand(s, 0.112 * s, 0.119 * s, 0.0085, 0.0085, { ...sh, arc: 2.25, nv: 1 }), 0.6);
      push(vampBand(s, -0.0465 * s, -0.004 * s, 0.006, 0.0065, { ...sh, arc: Math.PI, nv: 5 }), 0.8);
    }
    push(soleGeo(s, { toe, pointy, len: 0.17, grow: 0.0045, h: 0.007, y: -0.0725 }), 0.95, 1.1);
    push(soleGeo(s, { toe, pointy, len: 0.17, grow: 0.002, h: 0.02, y: -0.08 }), 0.36);
    if (heel) push(new THREE.LatheGeometry([[0, -0.126], [0.058, -0.126], [0.064, -0.12], [0.062, -0.1], [0.067, -0.092]].map(([x, y]) => new THREE.Vector2(x * s, y * s)), seg(12)).translate(0, 0, -0.008 * s), 0.36);
    const g = mergeGeometries(parts)!;
    g.userData.tinted = true;
    return g;
  });
}

/** Бровь: изогнутый сужающийся жгут от переносицы к виску (x > 0 — правая). */
export function browGeo(len = 0.15, thick = 0.028, arch = 0.025, angle = 0.15, side = 1): THREE.BufferGeometry {
  return cached(`brow|${len}|${thick}|${arch}|${angle}|${side}`, () => {
    const pts: THREE.Vector3[] = [];
    const n = 6;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(new THREE.Vector3(side * t * len, arch * Math.sin(t * Math.PI) - angle * len * t, -t * t * 0.05));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = 10;
    const radial = 6;
    const pos: number[] = [];
    const idx: number[] = [];
    const frames = curve.computeFrenetFrames(segs, false);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const c = curve.getPointAt(t);
      // Толще у переносицы, к виску сходит на нет
      const r = thick * (0.75 + 0.5 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5)) * (1 - t * 0.75);
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        const v = new THREE.Vector3().addScaledVector(frames.normals[i], Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r * 0.5);
        pos.push(c.x + v.x, c.y + v.y, c.z + v.z);
      }
    }
    for (let i = 0; i < segs; i++)
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}

/**
 * Голенище сапога: от щиколотки (y = 0) вверх на h, гармошка складок у щиколотки, раструб и отворот сверху.
 * fold — высота отворота (0 — без него).
 */
export function bootShaft(r: number, h: number, fold = 0.25, wrinkle = 1): THREE.BufferGeometry {
  return cached(`shaft|${r}|${h}|${fold}|${wrinkle}`, () => {
    const pts: THREE.Vector2[] = [];
    const n = DETAIL.level >= 2 ? 22 : 8;
    const top = h * (1 - fold);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      let rr = r * (0.92 + 0.12 * t * t);
      // Гармошка у щиколотки
      if (DETAIL.level >= 2) rr *= 1 + wrinkle * 0.06 * Math.max(0, Math.sin(t * Math.PI * 7)) * (1 - t) ** 1.5;
      pts.push(new THREE.Vector2(rr, top * t));
    }
    if (fold > 0) {
      // Отворот: выворачивается наружу и свисает вниз
      const rt = r * 1.05;
      pts.push(new THREE.Vector2(rt * 1.04, top + h * fold * 0.15));
      pts.push(new THREE.Vector2(rt * 1.14, top + h * fold * 0.05));
      pts.push(new THREE.Vector2(rt * 1.16, top - h * fold * 0.6));
      pts.push(new THREE.Vector2(rt * 1.1, top - h * fold * 0.72));
    }
    const g = new THREE.LatheGeometry(pts, seg(16));
    smoothNormals(g);
    return g;
  });
}

/** Губы: верхняя — «лук» с ямкой, нижняя полнее; центр рта в (0, 0, 0), смотрят в +z. */
export function lipsGeo(w = 0.11, full = 1, smile = 0): THREE.BufferGeometry {
  return cached(`lips|${w}|${full}|${smile}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const [dy, r, bow] of [[0.012, 0.016 * full, 1], [-0.014, 0.019 * full, 0]] as const) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8 - 0.5;
        const y = dy + smile * t * t * 0.4 - (bow ? 0.006 * Math.exp(-((t / 0.08) ** 2)) - 0.004 * Math.exp(-(((Math.abs(t) - 0.15) / 0.08) ** 2)) : 0);
        pts.push(new THREE.Vector3(t * w, y, -Math.abs(t) * w * 0.35));
      }
      const tb = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, r, 6, false);
      // Сходят на нет к уголкам
      const p = tb.attributes.position;
      const c = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        const seg = Math.floor(i / 7);
        const t = seg / 12;
        const k = Math.sin(t * Math.PI) ** 0.6;
        const ctr = new THREE.CatmullRomCurve3(pts).getPointAt(t, c);
        p.setXYZ(i, ctr.x + (p.getX(i) - ctr.x) * k, ctr.y + (p.getY(i) - ctr.y) * k * 0.7, ctr.z + (p.getZ(i) - ctr.z) * k * 0.6);
      }
      tb.deleteAttribute('uv');
      parts.push(tb.toNonIndexed());
    }
    const g = mergeGeometries(parts)!;
    smoothNormals(g);
    return g;
  });
}

/**
 * Перо: изогнутое опахало с округлым концом, местами надорванное (бородки расходятся клиньями), стержень валиком. Растёт из
 * основания (0,0,0) вверх по +y, выгнуто к +z. split — сколько надрывов по краю. Развёртка — под фактуру `plumeTex`; в вершинах — тон:
 * пух у основания светлее, кончик темнее, кромка с отливом.
 */
export function featherGeo(len: number, w: number, curl = 0.15, split = 5): THREE.BufferGeometry {
  return cached(`feather|${len}|${w}|${curl}|${split}`, () => {
    const hi = DETAIL.level >= 2;
    const segs = DETAIL.level >= 3 ? Math.round(Math.min(16, Math.max(9, 6 + len * 24))) : hi ? Math.round(Math.min(13, Math.max(8, 5 + len * 18))) : 7;
    const across = hi && w > 0.045 ? 6 : 4;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const sd = Math.round(len * 977 + w * 3571);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      // Узкий очин, быстро расходится в опахало, ровные бока и скруглённый конец с лёгким остриём
      const open = Math.min(1, Math.max(0, (t - 0.02) / 0.26));
      const end = Math.max(0, (t - 0.5) / 0.5);
      const half = w * (0.12 + 0.88 * Math.sin(open * Math.PI * 0.5) ** 0.8) * Math.sqrt(Math.max(0, 1 - end ** 2.6)) * (0.9 + 0.1 * t);
      const y = t * len;
      const z = curl * len * t * t;
      for (let j = 0; j <= across; j++) {
        const u = (j / across) * 2 - 1;
        const e = Math.abs(u);
        // Надрывы: у края опахало местами уходит внутрь клином, у левого и правого края — в разных местах
        const q = t * split + (u < 0 ? 0.37 : 0) + hash(sd) * 2;
        const cut = hi && split ? Math.max(0, 1 - ((q - Math.floor(q)) / 0.34)) * e * e * (t > 0.12 && t < 0.92 ? 0.34 : 0) * (0.4 + 0.6 * hash(sd + Math.floor(q) * 3 + (u < 0 ? 1 : 0))) : 0;
        const x = u * half * (1 - cut);
        // Опахало прогнуто крышей от стержня, бородки скошены к кончику
        pos.push(x, y + e * half * 0.55, z - e ** 1.4 * half * 0.3 + (e < 0.01 ? half * 0.1 * (1 - t) : 0));
        uv.push(0.5 + u * 0.47, 0.02 + t * 0.95);
        const k = (0.92 + 0.12 * (1 - t)) * (1 - 0.34 * THREE.MathUtils.smoothstep(t, 0.62, 1)) * (e < 0.01 ? 1.12 : 1 - 0.1 * e) * (t < 0.1 ? 0.75 + t * 2.5 : 1);
        col.push(k, k, k);
      }
    }
    const W = across + 1;
    for (let i = 0; i < segs; i++)
      for (let j = 0; j < across; j++) {
        const a = i * W + j;
        const b = a + W;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    smoothNormals(g);
    const back = g.clone();
    const bi = back.index!.array as Uint16Array | Uint32Array;
    for (let i = 0; i < bi.length; i += 3) {
      const t = bi[i];
      bi[i] = bi[i + 2];
      bi[i + 2] = t;
    }
    const bn = back.attributes.normal;
    const bc = back.attributes.color;
    for (let i = 0; i < bn.count; i++) {
      bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i));
      bc.setXYZ(i, bc.getX(i) * 0.72, bc.getY(i) * 0.72, bc.getZ(i) * 0.72);
    }
    back.translate(0, 0, -0.003);
    const out = mergeGeometries([g.toNonIndexed(), back.toNonIndexed()])!;
    out.userData.tinted = true;
    return out;
  });
}

/**
 * Страусовое перо вдоль изогнутого стержня pts: широкое мягкое опахало перекинуто через стержень, края поникают и распадаются на
 * длинные бородки. up — куда смотрит верх пера в начале, w — полуширина, fan — разворот вокруг стержня. Развёртка — под `plumeTex`.
 */
export function ostrich(key: string, pts: [number, number, number][], w: number, up: [number, number, number] = [0, 0, 1], seed = 1): THREE.BufferGeometry {
  return cached(`ostrich|${key}|${w}|${seed}`, () => {
    const hi = DETAIL.level >= 2;
    const n = hi ? 52 : 18;
    const m = hi ? 12 : 6;
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const nrm = new THREE.Vector3(...up).normalize();
    const c = new THREE.Vector3(), t0 = new THREE.Vector3(), side = new THREE.Vector3();
    for (const face of [0, 1]) {
      nrm.set(...up).normalize();
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        curve.getPointAt(t, c);
        curve.getTangentAt(t, t0);
        nrm.addScaledVector(t0, -nrm.dot(t0)).normalize();
        side.crossVectors(nrm, t0).normalize();
        // Пышнее всего ближе к концу, конец круглый
        const half = w * (0.25 + 0.75 * Math.sin(Math.min(1, t / 0.45) * Math.PI * 0.5)) * Math.sqrt(Math.max(0.0005, 1 - Math.max(0, (t - 0.72) / 0.28) ** 2.2));
        for (let j = 0; j <= m; j++) {
          const u = (j / m) * 2 - 1;
          const e = Math.abs(u);
          // Бородки: у края перо распадается на пряди разной длины
          const h1 = hash(seed * 31 + i * 7 + (u < 0 ? 3 : 0)), h2 = hash(seed * 17 + Math.floor(i / 3) * 5 + (u < 0 ? 1 : 0));
          const fray = e > 0.99 ? 0.74 + 0.4 * h1 : e > 0.8 ? 0.9 + 0.12 * h2 : 1;
          const ang = u * 1.32;
          const r = half * fray;
          const x = Math.sin(ang) * r * 0.86;
          const y = -(1 - Math.cos(ang)) * r * 0.95 + (face ? -0.012 : 0) + (e > 0.3 && e < 0.95 ? (h2 - 0.5) * 0.014 : 0);
          // Бородки скошены к концу пера
          const f = e * half * 0.5;
          pos.push(c.x + side.x * x + nrm.x * y + t0.x * f, c.y + side.y * x + nrm.y * y + t0.y * f, c.z + side.z * x + nrm.z * y + t0.z * f);
          uv.push(0.5 + u * 0.49, 0.02 + t * 1.9);
          const k = (e < 0.05 ? 1.1 : 0.74 + 0.36 * e) * (0.72 + 0.32 * Math.min(1, t * 2.2)) * (0.9 + 0.2 * h2) * (face ? 0.6 : 1);
          col.push(k, k, k);
        }
      }
    }
    const W = m + 1;
    for (const face of [0, 1])
      for (let i = 0; i < n; i++)
        for (let j = 0; j < m; j++) {
          const q = face * (n + 1) * W + i * W + j;
          if (face) idx.push(q, q + W, q + 1, q + 1, q + W, q + W + 1);
          else idx.push(q, q + 1, q + W, q + W, q + 1, q + W + 1);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Лицом туда, куда смотрит верх пера
    const v = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, Math.floor(n / 2) * W + m / 2);
    curve.getTangentAt(0.5, t0);
    nrm.set(...up).addScaledVector(t0, -new THREE.Vector3(...up).dot(t0));
    if (v.dot(nrm) < 0) {
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      g.setIndex(idx);
      g.computeVertexNormals();
    }
    g.userData.tinted = true;
    return g;
  });
}

/**
 * Мятая ткань: заломы поверх готовой формы — острые гребни и мягкие впадины по шуму, впадины темнее. f — сила в точке (по умолчанию
 * одинаковая). Нормали пересчитываются, развёртка прежняя.
 */
export function crumpled(key: string, src: THREE.BufferGeometry, amp: number, freq: [number, number, number], f: (x: number, y: number, z: number) => number = () => 1): THREE.BufferGeometry {
  if (DETAIL.level < 2) return src;
  return cached(`crumple|${key}|${amp}|${freq}`, () => {
    const g = src.clone();
    smoothNormals(g);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const old = g.attributes.color as THREE.BufferAttribute | undefined;
    const col: number[] = [];
    // Вершины шва стоят в одном месте: сдвигаются вместе, иначе шов расходится
    const met = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const key = `${Math.round(x * 2000 + 0.13)},${Math.round(y * 2000 + 0.13)},${Math.round(z * 2000 + 0.13)}`;
      const twin = met.get(key);
      if (twin !== undefined) {
        p.setXYZ(i, p.getX(twin), p.getY(twin), p.getZ(twin));
        col.push(col[twin * 3], col[twin * 3 + 1], col[twin * 3 + 2]);
        continue;
      }
      met.set(key, i);
      const w = 0.25 * noise3(x * 3.1 + 4, y * 3.1, z * 3.1);
      const q = 1 - 2 * Math.abs(noise3(x * freq[0] + w, y * freq[1] + w * 2, z * freq[2]));
      const k = f(x, y, z);
      const d = q * amp * k;
      p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
      const c = 1 - 0.3 * Math.max(0, 0.2 - q) * Math.min(1, k);
      col.push(old ? old.getX(i) * c : c, old ? old.getY(i) * c : c, old ? old.getZ(i) * c : c);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    smoothNormals(g);
    g.userData.tinted = true;
    return g;
  });
}

/** Описание одной пряди для пучка: путь от корня, куда смотрит лицевая сторона, ширина у корня. */
export interface LockSpec {
  pts: [number, number, number][];
  facing: [number, number, number];
  w: number;
  thick?: number;
  /** Ширина у корня в долях полной: линия роста волос — широкие корни, иначе выходит пила. */
  root?: number;
}

interface LockOut {
  pos: number[];
  uv: number[];
  col: number[];
  idx: number[];
}

/**
 * Одна прядь: лента с выпуклым сечением и бороздками отдельных жгутиков, у корня собрана в точку (край волос не выглядит
 * срезанным), к середине шире, к кончику сходит в остриё. Лицо и изнанка — разные вершины (нормали гладкие, без граней). Цвет: корень темнее, кончик светлее.
 */
function pushLock(o: LockOut, spec: LockSpec, segs: number, seed: number) {
  const curve = new THREE.CatmullRomCurve3(spec.pts.map((p) => new THREE.Vector3(...p)));
  const face = new THREE.Vector3(...spec.facing).normalize();
  const thick = spec.thick ?? 0.6;
  const hi = DETAIL.level >= 2;
  // Лицевая сторона прорезана бороздками, изнанка плоская — её почти не видно, ей хватает двух полос
  const across = [hi ? (DETAIL.level === 2 && spec.w < 0.05 ? 4 : 6) : 3, hi ? 2 : 1];
  const base = o.pos.length / 3;
  const R = across[0] + across[1] + 2;
  const len = curve.getLength();
  const tone = 0.93 + 0.14 * hash(seed * 7 + 3);
  const rt = spec.root ?? 0.14;
  const u0 = hash(seed * 13 + 1);
  const c = new THREE.Vector3();
  const tg = new THREE.Vector3();
  const side = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, c);
    curve.getTangentAt(t, tg);
    side.crossVectors(tg, face);
    if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
    side.normalize();
    nrm.crossVectors(side, tg).normalize();
    const half = spec.w * (rt + (1 - rt) * Math.sin(Math.min(1, t * 3) * Math.PI * 0.5)) * Math.max(0.02, 1 - t ** 1.9) ** 0.85;
    for (const back of [0, 1])
      for (let j = 0; j <= across[back]; j++) {
        const u = j / across[back] - 0.5;
        const bow = 1 - 4 * u * u;
        // Жгутики: бороздки вдоль пряди, у кончика сходятся
        const groove = !back && hi && j % 2 === 0 && j > 0 && j < across[0] ? -0.16 * (1 - t * 0.6) : 0;
        const h = back ? bow * half * thick * 0.12 - half * 0.3 : (bow + groove) * half * thick - half * 0.25;
        o.pos.push(c.x + side.x * u * 2 * half + nrm.x * h, c.y + side.y * u * 2 * half + nrm.y * h, c.z + side.z * u * 2 * half + nrm.z * h);
        o.uv.push(u0 + (j / across[back]) * Math.max(0.12, spec.w * 2.4), 1 - t * len * 1.6);
        const k = tone * (0.8 + 0.32 * Math.min(1, t * 1.8)) * (back ? 0.62 : 1 + groove * 1.1) * (0.86 + 0.14 * bow);
        o.col.push(k, k, k);
      }
  }
  for (let i = 0; i < segs; i++) {
    const row = base + i * R;
    for (let j = 0; j < across[0]; j++) o.idx.push(row + j, row + R + j, row + j + 1, row + R + j, row + R + j + 1, row + j + 1);
    for (let j = 0; j < across[1]; j++) {
      const A = row + across[0] + 1 + j;
      o.idx.push(A, A + 1, A + R, A + R, A + 1, A + R + 1);
    }
  }
}

/**
 * Прядь, распущенная на k тонких прядок: каждая чуть своей длины, изгиба и тона, к кончику расходятся. Так волосы у
 * настоящих голов (realhead.ts) выглядят волосами, а не полосками.
 */
function pushWisps(o: LockOut, spec: LockSpec, seed: number, k: number, grown?: Grown) {
  const P = spec.pts.map((p) => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(P);
  const face = new THREE.Vector3(...spec.facing).normalize();
  const thick = spec.thick ?? 0.6;
  const rt = Math.max(0.55, spec.root ?? 0);
  const len = curve.getLength();
  const segs = Math.round((len < 0.13 ? 4 : len < 0.3 ? 6 : 8) * (DETAIL.level > 2 ? 1.25 : 1));
  const [c, tg, side, nrm, at] = Array.from({ length: 5 }, () => new THREE.Vector3());
  for (let q = 0; q < k; q++) {
    const h = (n: number) => hash(seed * 31 + q * 7 + n);
    const lane = ((q + 0.5) / k - 0.5) * 2 + (h(1) - 0.5) * 0.35;
    const end = 0.8 + 0.2 * h(2);
    const w = ((spec.w * 1.5) / k) * (0.8 + 0.5 * h(3));
    const out = (h(4) - 0.5) * 0.35 + (1 - lane * lane) * 0.5;
    const stray = (h(5) - 0.5) * 0.7;
    const tone = 0.74 + 0.52 * h(6);
    const base = o.pos.length / 3;
    // Прядка, начатая на лице, растёт с линии волос
    let from = 0;
    if (grown) {
      for (; from < 0.62; from += 0.02) {
        curve.getPointAt(from, c);
        side.crossVectors(curve.getTangentAt(from, tg), face).normalize();
        c.addScaledVector(side, spec.w * lane * rt);
        if (grown(c.x, c.y, c.z) > (h(8) - 0.6) * 0.03) break;
      }
      if (from >= 0.62) from = 0;
    }
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const at01 = from + (end - from) * t;
      curve.getPointAt(at01, c);
      curve.getTangentAt(at01, tg);
      side.crossVectors(tg, face);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
      side.normalize();
      nrm.crossVectors(side, tg).normalize();
      const body = rt + (1 - rt) * Math.sin(Math.min(1, t * 3) * Math.PI * 0.5);
      const across = spec.w * lane * body * (1 - 0.45 * t * t) + spec.w * stray * t * t;
      const lift = spec.w * thick * out * body;
      const half = w * 0.5 * Math.min(1, 0.16 + t * 3.2) * Math.max(0.03, 1 - t ** 2.4);
      at.copy(c).addScaledVector(side, across).addScaledVector(nrm, lift);
      // Лицо — гребень из трёх точек, изнанка — плоская полоса
      for (const [u, r, back] of [[-1, -0.25, 0], [0, 0.55, 0], [1, -0.25, 0], [1, -0.3, 1], [-1, -0.3, 1]] as const) {
        o.pos.push(at.x + side.x * u * half + nrm.x * r * half, at.y + side.y * u * half + nrm.y * r * half, at.z + side.z * u * half + nrm.z * r * half);
        o.uv.push(h(7) + u * 0.03, 1 - t * 0.8);
        const v = tone * (0.72 + 0.42 * Math.min(1, t * 1.6)) * (back ? 0.6 : u ? 0.82 : 1.08);
        o.col.push(v, v, v);
      }
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 5;
      for (const j of [0, 1, 3]) o.idx.push(a + j, a + 5 + j, a + j + 1, a + 5 + j, a + 6 + j, a + j + 1);
    }
  }
}

/** Насколько точка головы выше линии роста волос (больше нуля — волосы, меньше — лицо). */
export type Grown = (x: number, y: number, z: number) => number;

/**
 * Пучок прядей одной геометрией (волосы, борода, шерсть, грива). В вершинах — тон пряди (корень темнее). fray — распустить каждую
 * на столько прядок; grown — где растут волосы: корни прядок не заходят на лицо.
 */
export function lockBundle(key: string, specs: LockSpec[], fray = 0, grown?: Grown): THREE.BufferGeometry {
  return cached(`bundle|${key}|${fray}`, () => {
    const segs = DETAIL.level >= 3 ? 9 : DETAIL.level === 2 ? 7 : 4;
    const o: LockOut = { pos: [], uv: [], col: [], idx: [] };
    if (fray && DETAIL.level > 1) specs.forEach((s, i) => pushWisps(o, s, i, Math.max(3, Math.round((fray * s.w) / 0.055)), grown));
    else
    // Короткому клоку хватает меньше колен: изгиб тот же, а мех не весит как всё остальное вместе
    specs.forEach((s, i) => {
      let l = 0;
      for (let j = 1; j < s.pts.length; j++) l += Math.hypot(s.pts[j][0] - s.pts[j - 1][0], s.pts[j][1] - s.pts[j - 1][1], s.pts[j][2] - s.pts[j - 1][2]);
      pushLock(o, s, DETAIL.level === 2 && l < 0.22 ? 5 : segs, i);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
    g.setIndex(o.idx);
    g.computeVertexNormals();
    g.userData.tinted = true;
    return g;
  });
}

/**
 * Коса из трёх прядей вдоль кривой: пряди ходят восьмёркой и ложатся друг на друга. `out` — направление «наружу» в точке
 * кривой (по умолчанию от оси головы), `loops` — число перехлёстов, к концу коса тоньше в `taper` раз.
 */
export function plait(key: string, pts: [number, number, number][], r: number, loops: number, taper = 0.6): THREE.BufferGeometry {
  return cached(`plait|${key}|${r}|${loops}|${taper}`, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const len = curve.getLength();
    const N = Math.round(loops * (DETAIL.level >= 3 ? 9 : DETAIL.level === 2 ? 7 : 4));
    const ring = DETAIL.level >= 2 ? 7 : 5;
    const o: LockOut = { pos: [], uv: [], col: [], idx: [] };
    const fr = Array.from({ length: N + 1 }, (_, i) => {
      const c = curve.getPointAt(i / N);
      const tg = curve.getTangentAt(i / N);
      const nr = new THREE.Vector3(c.x, c.y * 0.15, c.z);
      nr.addScaledVector(tg, -nr.dot(tg)).normalize();
      return { c, tg, nr, sd: new THREE.Vector3().crossVectors(tg, nr) };
    });
    const at = (k: number, i: number) => {
      const t = i / N;
      const a = t * loops * Math.PI * 2 + (k * Math.PI * 2) / 3;
      const R = r * (1 - (1 - taper) * t);
      const { c, nr, sd } = fr[Math.min(N, Math.max(0, i))];
      return c.clone().addScaledVector(sd, Math.sin(a) * R * 0.62).addScaledVector(nr, Math.sin(a * 2) * R * 0.42);
    };
    for (let k = 0; k < 3; k++) {
      const base = o.pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const p = at(k, i);
        const tg = at(k, Math.min(N, i + 1)).sub(at(k, Math.max(0, i - 1))).normalize();
        const n1 = fr[i].nr.clone().addScaledVector(tg, -fr[i].nr.dot(tg)).normalize();
        const s1 = new THREE.Vector3().crossVectors(tg, n1);
        const R = r * (1 - (1 - taper) * t) * (i === 0 || i === N ? 0.35 : 1);
        // Глубже в косе — темнее
        const depth = Math.sin((t * loops * Math.PI * 2 + (k * Math.PI * 2) / 3) * 2);
        for (let j = 0; j <= ring; j++) {
          const a = (j / ring) * Math.PI * 2;
          const cr = 1 + 0.05 * Math.cos(a * 5);
          const q = p.clone().addScaledVector(s1, Math.cos(a) * R * 0.5 * cr).addScaledVector(n1, Math.sin(a) * R * 0.4 * cr);
          o.pos.push(q.x, q.y, q.z);
          o.uv.push((j / ring) * 0.35 + k * 0.31, t * len * 1.8);
          const v = 0.82 + 0.2 * depth + 0.12 * Math.sin(a);
          o.col.push(v, v, v);
        }
      }
      const W = ring + 1;
      for (let i = 0; i < N; i++)
        for (let j = 0; j < ring; j++) {
          const a = base + i * W + j;
          o.idx.push(a, a + W, a + 1, a + W, a + W + 1, a + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
    g.setIndex(o.idx);
    smoothNormals(g);
    g.userData.tinted = true;
    return g;
  });
}

export interface FurRingOpts {
  /** Насколько пряди отходят от тела к кончику (доля длины). */
  flare?: number;
  /** Сектор: начало и размах (угол 0 — +z, перёд). */
  arc0?: number;
  arcLen?: number;
  /** Сплюснутость кольца по z (торс шире, чем глубже). */
  zScale?: number;
  /** Разброс длины и угла. */
  jitter?: number;
  /** Кончики подгибаются обратно к телу. */
  curl?: number;
  seed?: number;
  /** Смещение по углу на полшага — для второго слоя другого цвета. */
  offset?: number;
  /** Насколько короче пряди спереди (воротник не выглядит бородой). */
  front?: number;
}

/**
 * Кольцо шерсти: n прядей по окружности радиуса r вокруг оси y, свисают вниз на len и отходят наружу.
 * Несколько колец разного цвета одно под другим дают лохматую шкуру с внятными клоками вместо «шипов».
 */
export function furRing(key: string, r: number, n: number, len: number, w: number, o: FurRingOpts = {}): THREE.BufferGeometry {
  const { flare = 0.45, arc0 = 0, arcLen = Math.PI * 2, zScale = 1, jitter = 0.25, curl = 0.15, seed = 1, offset = 0, front = 0 } = o;
  return cached(`furRing|${key}|${r}|${n}|${len}|${w}|${flare}|${arc0}|${arcLen}|${zScale}|${jitter}|${curl}|${seed}|${offset}|${front}`, () => {
    const specs: LockSpec[] = [];
    const full = arcLen >= Math.PI * 2 - 1e-3;
    for (let i = 0; i < n; i++) {
      const k = full ? (i + offset) / n : n === 1 ? 0.5 : (i + offset * 0.5) / (n - 1 + offset * 0.5);
      const a = arc0 + k * arcLen + (hash(seed * 41 + i) - 0.5) * jitter * (arcLen / n);
      const L = len * (1 + (hash(seed * 23 + i) - 0.5) * jitter * 1.6) * (1 - front * Math.max(0, Math.cos(a)) ** 1.5);
      const ox = Math.sin(a), oz = Math.cos(a) * zScale;
      const rx = ox * r, rz = oz * r;
      const lean = (hash(seed * 59 + i) - 0.5) * jitter * 0.6;
      const tx = Math.cos(a), tz = -Math.sin(a);
      const pts: [number, number, number][] = [
        [rx, 0, rz],
        [rx + ox * flare * 0.45 * L + tx * lean * L * 0.3, -0.45 * L, rz + oz * flare * 0.45 * L + tz * lean * L * 0.3],
        [rx + ox * flare * (0.9 - curl) * L + tx * lean * L, -L, rz + oz * flare * (0.9 - curl) * L + tz * lean * L],
      ];
      specs.push({ pts, facing: [ox, 0.25, oz], w });
    }
    return lockBundle(`ring|${key}|${r}|${n}|${len}|${w}|${flare}|${arc0}|${arcLen}|${zScale}|${jitter}|${curl}|${seed}|${offset}|${front}`, specs);
  });
}

/**
 * Волчья морда вдоль +z: широкое основание у черепа, сужается к носу, спинка плоская, низ подрезан под
 * челюсть. Основание в z = z0, кончик в z0 + len.
 */
export function muzzleGeo(len = 0.48, r0 = 0.2, r1 = 0.085, z0 = 0.18): THREE.BufferGeometry {
  return cached(`muzzle|${len}|${r0}|${r1}|${z0}`, () => {
    const pts: THREE.Vector2[] = [];
    const n = DETAIL.level >= 2 ? 14 : 7;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // Скругление кончика
      const tip = t > 0.85 ? Math.sqrt(Math.max(0, 1 - ((t - 0.85) / 0.15) ** 2)) : 1;
      pts.push(new THREE.Vector2(THREE.MathUtils.lerp(r0, r1, t ** 0.8) * tip + 1e-4, t * len));
    }
    const g = new THREE.LatheGeometry(pts, seg(14));
    g.rotateX(Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      let y = p.getY(i);
      const z = p.getZ(i);
      const t = z / len;
      y = y > 0 ? y * 0.72 : y * 0.62;
      // Переносица: спинка опускается к носу, у основания — подъём ко лбу
      y += 0.05 * (1 - t) ** 2 - 0.02 * t;
      p.setXYZ(i, x * (1 - 0.1 * t), y, z + z0);
    }
    smoothNormals(g);
    return g;
  });
}

/** Копия геометрии с умноженной развёрткой: мелкая фактура (шерсть) не растягивается на длинных деталях. */
export function uvTile(src: THREE.BufferGeometry, key: string, su: number, sv: number): THREE.BufferGeometry {
  return cached(`uvTile|${key}|${su}|${sv}`, () => {
    const g = src.clone();
    const uv = g.attributes.uv;
    if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return g;
  });
}

export interface BeardOpts {
  /** Распустить пряди на прядки (lockBundle). */
  fray?: number;
  /** Полуширина челюсти (корни прядей). */
  w?: number;
  /** Длина бороды под подбородком. */
  len?: number;
  /** Сколько прядей. */
  n?: number;
  /** Насколько кончик сходится к середине (0 — лопатой, 1 — клином). */
  taper?: number;
  /** Вперёд-назад: кончик выдвинут (z). */
  jut?: number;
  /** Корни: y у подбородка и насколько поднимаются к вискам. */
  y0?: number;
  rise?: number;
  /** z корней у подбородка и насколько уходят назад к ушам. */
  z0?: number;
  back?: number;
  seed?: number;
}

/**
 * Борода прядями: корни по дуге челюсти (от висков к подбородку), пряди спадают вниз и сходятся к кончику.
 * Координаты головы (радиус ≈ 0.4, лицо в +z).
 */
export function beardGeo(key: string, o: BeardOpts = {}): THREE.BufferGeometry {
  const { w = 0.3, len = 0.36, n = 14, taper = 0.7, jut = 0.04, y0 = -0.2, rise = 0.18, z0 = 0.34, back = 0.2, seed = 1, fray = 0 } = o;
  return cached(`beard|${key}|${fray}`, () => {
    const specs: LockSpec[] = [];
    const cnt = DETAIL.level >= 2 ? n : Math.ceil(n * 0.6);
    for (let i = 0; i < cnt; i++) {
      const t = cnt === 1 ? 0 : (i / (cnt - 1)) * 2 - 1;
      const j = (hash(seed * 31 + i) - 0.5) * 0.12;
      const x = t * w;
      const y = y0 + rise * t * t;
      const z = z0 - back * t * t;
      const L = len * (1 - 0.45 * t * t) * (1 + j);
      const tipX = x * (1 - taper) + j * 0.1;
      specs.push({
        pts: [
          [x, y, z],
          [x * 1.02 + j * 0.05, y - L * 0.45, z + jut * 0.8],
          [tipX, y - L, z + jut - 0.02 * t * t],
        ],
        facing: [t * 0.9, -0.15, 1],
        w: (w / cnt) * 2.6,
        thick: 0.7,
      });
    }
    return lockBundle(`beard|${key}|${cnt}`, specs, fray);
  });
}

/**
 * Купол наплечника с толщиной: наружная и внутренняя поверхности и скруглённый край. Полусфера без толщины
 * снизу видна как пустая скорлупка; у этого купола виден срез кожи или стали.
 */
export function shellDome(r: number, thick = 0.018, flare = 0.06): THREE.BufferGeometry {
  return cached(`shell|${r}|${thick}|${flare}`, () => {
    const pts: THREE.Vector2[] = [];
    const n = DETAIL.level >= 2 ? 10 : 5;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2);
      // Край чуть отогнут наружу
      const k = 1 + flare * Math.max(0, (i / n - 0.75) / 0.25) ** 2;
      pts.push(new THREE.Vector2(Math.sin(a) * r * k + 1e-4, Math.cos(a) * r));
    }
    const rr = pts[pts.length - 1].x;
    pts.push(new THREE.Vector2(rr - thick * 0.15, -thick * 0.45));
    pts.push(new THREE.Vector2(rr - thick, -thick * 0.2));
    for (let i = n; i >= 0; i--) {
      const a = (i / n) * (Math.PI / 2);
      const k = 1 + flare * Math.max(0, (i / n - 0.75) / 0.25) ** 2;
      const ri = r - thick;
      pts.push(new THREE.Vector2(Math.max(1e-4, Math.sin(a) * ri * k - thick * 0.0), Math.cos(a) * ri));
    }
    const g = new THREE.LatheGeometry(pts, seg(18));
    smoothNormals(g);
    return g;
  });
}

/**
 * Обрезка геометрии: остаются треугольники, центр которых проходит keep(x, y, z). Так из формы торса
 * выкраивается жилет (без подола, с вырезом); key — имя выкройки для кэша.
 */
export function clipTris(key: string, src: THREE.BufferGeometry, keep: (x: number, y: number, z: number) => boolean): THREE.BufferGeometry {
  return cached(`clip|${key}`, () => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    const names = Object.keys(g.attributes);
    const p = g.attributes.position;
    const outs: Record<string, number[]> = {};
    for (const n of names) outs[n] = [];
    for (let t = 0; t < p.count; t += 3) {
      const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3;
      const cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
      const cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
      if (!keep(cx, cy, cz)) continue;
      for (const n of names) {
        const a = g.attributes[n];
        for (let k = 0; k < 3; k++) for (let c = 0; c < a.itemSize; c++) outs[n].push(a.array[(t + k) * a.itemSize + c]);
      }
    }
    const r = new THREE.BufferGeometry();
    for (const n of names) r.setAttribute(n, new THREE.Float32BufferAttribute(outs[n], g.attributes[n].itemSize));
    g.dispose();
    return r;
  });
}

/**
 * Лента по поверхности (ремень, кант, строчка): ломаная pts в плоскости xy, глубина — zf(x, y) + off.
 * Ширина w поперёк ломаной; UV — в мировых единицах, фактура не растягивается.
 */
export function surfRibbon(key: string, pts: [number, number][], w: number, zf: (x: number, y: number) => number, off = 0.006, n = 16): THREE.BufferGeometry {
  return cached(`ribbon|${key}`, () => {
    // Равномерные точки вдоль ломаной
    const seglen: number[] = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      seglen.push(l);
      total += l;
    }
    const at = (d: number): [number, number, number, number] => {
      let i = 0;
      while (i < seglen.length - 1 && d > seglen[i]) d -= seglen[i++];
      const k = Math.min(1, d / Math.max(1e-6, seglen[i]));
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const l = Math.max(1e-6, seglen[i]);
      return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, -(y1 - y0) / l, (x1 - x0) / l];
    };
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const d = (total * i) / n;
      const [x, y, nx, ny] = at(d);
      for (const s of [-1, 1]) {
        const px = x + nx * s * w * 0.5;
        const py = y + ny * s * w * 0.5;
        pos.push(px, py, zf(px, py) + off);
        uv.push(d * 2, (s + 1) * 0.25 * w * 4);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    smoothNormals(g);
    return g;
  });
}

/**
 * Тканевая повязка вокруг головы: лента по профилю prof ([радиус, y]), сзади оттянута (затылок глубже лба),
 * с мелкими складками-морщинами, где ткань натянута.
 */
export function headBand(key: string, prof: [number, number][], back = 1.13, wrinkle = 0.006): THREE.BufferGeometry {
  return cached(`band|${key}|${back}|${wrinkle}`, () => {
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), seg(32));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      const y = p.getY(i);
      let z = p.getZ(i);
      const a = Math.atan2(x, z);
      const k = 1 + (wrinkle / 0.42) * (Math.sin(a * 7 + y * 40) * 0.6 + Math.sin(a * 13 - y * 25) * 0.4);
      x *= k;
      z *= k;
      if (z < 0) z *= back;
      p.setXYZ(i, x, y, z);
    }
    smoothNormals(g);
    return g;
  });
}

/**
 * Лама наплечника — дуга с настоящей толщиной и отогнутым нижним краем (снизу и с торцов не просвечивает). Ось — вниз от плеча,
 * середина дуги смотрит на +x; r0, r1 — радиус верхнего и нижнего края, h — высота, half — полудуга.
 */
export function pauldronLame(r0: number, r1: number, h: number, half = 1.75, thick = 0.012): THREE.BufferGeometry {
  return cached(`lame|${r0}|${r1}|${h}|${half}|${thick}`, () => {
    const prof: [number, number][] = [[r0 - thick, 0], [r0, 0.002], [(r0 + r1) / 2 + 0.004, -h * 0.5], [r1, -h * 0.9], [r1 + 0.008, -h], [r1 - 0.002, -h - 0.007], [r1 - thick, -h * 0.94], [r0 - thick, 0]];
    const nu = seg(14);
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const a = -half + u * half * 2;
      // К концам лама сужается и подтягивается вверх
      const e = Math.pow(Math.abs(u * 2 - 1), 3);
      for (let k = 0; k < prof.length; k++) {
        const [r, y] = prof[k];
        pos.push(Math.cos(a) * r, y * (1 - 0.35 * e), Math.sin(a) * r);
        uv.push(u * 2, k / (prof.length - 1));
      }
    }
    const w = prof.length;
    for (let i = 0; i < nu; i++) for (let k = 0; k < w - 1; k++) {
      const q = i * w + k;
      idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
    }
    // Торцы
    for (const [i, flip] of [[0, false], [nu, true]] as const) for (let k = 1; k < w - 2; k++) {
      const q = i * w;
      if (flip) idx.push(q, q + k + 1, q + k);
      else idx.push(q, q + k, q + k + 1);
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    if (g.index) g = g.toNonIndexed();
    g.computeVertexNormals();
    creased(g);
    return g;
  });
}

/** Гладкие нормали с сохранением рёбер: усредняются только грани, сходящиеся под небольшим углом. */
function creased(g: THREE.BufferGeometry, cos = 0.6) {
  const p = g.attributes.position, n = g.attributes.normal;
  const at = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e4)}|${Math.round(p.getY(i) * 1e4)}|${Math.round(p.getZ(i) * 1e4)}`;
    const l = at.get(k);
    if (l) l.push(i);
    else at.set(k, [i]);
  }
  const src = (n.array as Float32Array).slice();
  for (const l of at.values()) for (const i of l) {
    let x = 0, y = 0, z = 0;
    for (const j of l) if (src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2] > cos) {
      x += src[j * 3]; y += src[j * 3 + 1]; z += src[j * 3 + 2];
    }
    const L = Math.hypot(x, y, z) || 1;
    n.setXYZ(i, x / L, y / L, z / L);
  }
}

/**
 * Рваная юбка: складки и край лохмотьями — зубцы разной длины, между ними глубокие разрывы. Профиль [радиус, y] сверху вниз.
 */
export function raggedSkirt(key: string, r0: number, r1: number, y0: number, y1: number, tears: number, seed = 1): THREE.BufferGeometry {
  return cached(`ragskirt|${key}|${r0}|${r1}|${y0}|${y1}|${tears}|${seed}`, () => {
    const nu = tears * (DETAIL.level >= 2 ? 8 : 4), nv = DETAIL.level >= 2 ? 8 : 4;
    const rnd = (i: number) => Math.abs((Math.sin((((i % tears) + tears) % tears) * 78.2 + seed * 31.7) * 43758.5) % 1);
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const t = j / nv, a = (i / nu) * Math.PI * 2;
      const c = (i / nu) * tears, k = Math.floor(c), f = c - k;
      // Лоскут: длинный язык с косым краем, разрыв до трети высоты
      const pk = 0.35 + rnd(k) * 0.3;
      const tooth = f < pk ? f / pk : (1 - f) / (1 - pk);
      const len = 0.62 + (0.22 + 0.34 * rnd(k + 5)) * Math.pow(tooth, 0.7);
      const wave = Math.cos(a * Math.round(tears * 0.8) + seed) * 0.7 + Math.sin(a * 5 + seed) * 0.3;
      const v = t * len;
      const r = r0 + (r1 - r0) * Math.pow(v, 0.85) + wave * 0.017 * v + (tooth - 0.5) * 0.018 * t * v;
      pos.push(Math.sin(a) * r, y0 + (y1 - y0) * v, Math.cos(a) * r);
      uv.push((i / nu) * 4, v);
      const d = (1 - 0.22 * Math.max(0, -wave) * v) * (1 - 0.35 * Math.pow(t, 6));
      col.push(d, d * 0.97, d * 0.94);
    }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const q = j * w + i;
      idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    smoothNormals(g);
    g.userData.tinted = true;
    return g;
  });
}
