import * as THREE from 'three';
import { smoothNormals } from './anatomy';
import { DETAIL } from './detail';
import { fine } from './details';
import { G, part, toon } from './toon';
import { boxFlowers } from './plants';
import { lanternHead } from './props';
import { ashlarTex, boardTex, shingleTex, woodTex } from './textures';
import { memo } from './pace';

/**
 * Архитектурные детали поселения: геометрии с развёрткой «в метрах» (камни и доски одного размера на любой
 * стене), двускатные и конические крыши с черепицей и свесами, окна с рамами, ставнями и ящиками цветов,
 * двери с косяками и петлями, трубы, изогнутые участки крепостной стены, круглые башни с зубцами.
 * Всё статичное — сцена склеивает детали (bakeStatic) в несколько отрисовок.
 */

export const IRON = 0x3c3c44;
export const TIMBER = 0x4a3020;
export const LIGHT_STONE = 0xcfc6b6;

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return memo(cache, `${DETAIL.level}|${key}`, make);
}
const k3 = (...n: number[]) => n.map((v) => v.toFixed(3)).join('|');

/** Брусок, у которого текстура ложится «в метрах»: один повтор на tile метров по каждой грани. */
export function wbox(w: number, h: number, d: number, tile = 2): THREE.BufferGeometry {
  return cached(`wbox|${k3(w, h, d, tile)}`, () => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    // Грани BoxGeometry: +x, −x, +y, −y, +z, −z — по 4 вершины
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * dims[f][0]) / tile, (uv.getY(k) * dims[f][1]) / tile);
    }
    return g;
  });
}

/** Цилиндр с развёрткой «в метрах» по боковой поверхности (башни, колонны, брёвна). */
export function wcyl(rt: number, rb: number, h: number, n: number, tile = 2): THREE.BufferGeometry {
  return cached(`wcyl|${k3(rt, rb, h, tile)}|${n}`, () => {
    const g = new THREE.CylinderGeometry(rt, rb, h, n, 1);
    const uv = g.attributes.uv;
    const side = (n + 1) * 2;
    const circ = Math.PI * (rt + rb);
    for (let i = 0; i < side; i++) uv.setXY(i, (uv.getX(i) * circ) / tile, (uv.getY(i) * h) / tile);
    return g;
  });
}

/**
 * Скат крыши: плита длиной slope (по x, вниз по скату), толщиной thick, вдоль конька len (по z).
 * Ряды черепицы идут вдоль конька, скруглённым краем вниз по скату (down = +1 — вниз к +x).
 */
function slabGeo(slope: number, thick: number, len: number, tile: number, down: 1 | -1): THREE.BufferGeometry {
  return cached(`slab|${k3(slope, thick, len, tile)}|${down}`, () => {
    const g = new THREE.BoxGeometry(slope, thick, len);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / tile, (-down * p.getX(i)) / tile);
    return g;
  });
}

export interface RoofOpts {
  color: number;
  map?: THREE.Texture;
  /** Свес за стены (по скату и с торцов). */
  ov?: number;
  thick?: number;
  /** Размер повтора текстуры, м. */
  tile?: number;
  /** Цвет ветровых досок и конька. */
  edge?: number;
  metal?: number;
  rough?: number;
  /** Скруглённый конёк (солома) вместо бруса. */
  round?: boolean;
}

/**
 * Двускатная крыша над домом шириной w (по x) и длиной len (по z): низ ската — y = 0 у стен x = ±w/2,
 * конёк на высоте rise. Скаты с толщиной и свесами, ветровые доски по торцам, брус конька.
 */
export function gableRoof(w: number, rise: number, len: number, o: RoofOpts): THREE.Group {
  const g = new THREE.Group();
  const ov = o.ov ?? 0.28;
  const t = o.thick ?? 0.1;
  const tile = o.tile ?? 1.4;
  const half = w / 2;
  const th = Math.atan2(rise, half);
  // Скат продлеваем за стену на ov по горизонтали
  const L = Math.hypot(half, rise) * (1 + ov / half);
  const map = o.map ?? shingleTex();
  for (const s of [-1, 1] as const) {
    const cx = s * Math.cos(th) * (L / 2) + s * Math.sin(th) * (t / 2);
    const cy = rise - Math.sin(th) * (L / 2) + Math.cos(th) * (t / 2);
    g.add(part(slabGeo(L, t, len + ov * 2, tile, s), o.color, { pos: [cx, cy, 0], rot: [0, 0, -s * th], map, metal: o.metal, rough: o.rough, outline: false }));
    // Ветровые доски по торцам
    if (o.edge !== undefined) for (const z of [-1, 1]) g.add(part(wbox(L, 0.16, 0.06, 1.5), o.edge, { pos: [cx - s * Math.sin(th) * 0.05, cy - Math.cos(th) * 0.05, z * (len / 2 + ov + 0.02)], rot: [0, 0, -s * th], map: woodTex(), outline: false }));
  }
  const ridgeY = rise + t / Math.cos(th) - 0.02;
  if (o.round) g.add(part(G.cyl(t * 1.3, t * 1.3, len + ov * 2.1, 8), o.color, { pos: [0, ridgeY - t * 0.4, 0], rot: [Math.PI / 2, 0, 0], map, outline: false }));
  else g.add(part(wbox(0.14, 0.12, len + ov * 2 + 0.06, 1.5), o.edge ?? TIMBER, { pos: [0, ridgeY, 0], map: o.metal ? undefined : woodTex(), metal: o.metal, outline: false }));
  return g;
}

/** Фронтон: треугольник стены под скатами (ширина w, высота h, толщина d), развёртка в метрах. */
export function gableGeo(w: number, h: number, d: number, tile = 2): THREE.BufferGeometry {
  return cached(`gable|${k3(w, h, d, tile)}`, () => {
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, 0);
    sh.lineTo(w / 2, 0);
    sh.lineTo(0, h);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false });
    g.translate(0, 0, -d / 2);
    const p = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) / tile, p.getY(i) / tile);
    g.computeVertexNormals();
    return g;
  });
}

/** Конусная крыша башни с расширением у карниза (по профилю), черепица рядами вокруг. */
export function coneRoofGeo(r: number, h: number, flare = 0.25, tile = 1.4): THREE.BufferGeometry {
  return cached(`cone|${k3(r, h, flare, tile)}`, () => {
    const prof: THREE.Vector2[] = [];
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      // Вогнутый профиль: у карниза пологий, к шпилю круче
      const rr = r * (1 - t) * (1 - flare * Math.sin(t * Math.PI) * 0.6);
      prof.push(new THREE.Vector2(Math.max(0.001, rr), h * Math.pow(t, 0.85 + flare * 0.6)));
    }
    const g = new THREE.LatheGeometry(prof, Math.max(10, Math.round(16 * (DETAIL.level >= 2 ? 1.5 : 1))));
    const uv = g.attributes.uv;
    const slant = Math.hypot(r, h);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * Math.PI * 2 * r * 0.6) / tile, (uv.getY(i) * slant) / tile);
    smoothNormals(g);
    return g;
  });
}

/** Полукруг (верх арки окна или двери) толщиной d. */
export function halfDisc(r: number, d: number): THREE.BufferGeometry {
  return cached(`half|${k3(r, d)}`, () => new THREE.CylinderGeometry(r, r, d, DETAIL.level > 1 ? 24 : 14, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2));
}

/** Полукольцо арки (обрамление) радиуса r. */
export function archRing(r: number, t: number): THREE.BufferGeometry {
  return cached(`archr|${k3(r, t)}`, () => new THREE.TorusGeometry(r, t, 6, DETAIL.level > 1 ? 24 : 14, Math.PI));
}

/** Очередной ящик с цветами — своей расцветки. */
let flowerBox = 0;
/** С какого цвета начать: дом собирается порциями и не раз, а цветы на окнах должны выйти те же. */
export const flowersFrom = (n: number) => void (flowerBox = n);

export interface WindowOpts {
  w: number;
  h: number;
  /** Рама и переплёт. */
  frame: number;
  /** Ставни (цвет) или нет. */
  shutter?: number;
  /** Сила тёплого света в окне. */
  lit?: number;
  /** Ящик с цветами под окном. */
  flowers?: boolean;
  /** Каменная перемычка и подоконник (цвет) вместо деревянных. */
  stone?: number;
  /** Арочный верх. */
  arch?: boolean;
  /** Цвет стекла (храм — зелёный свет). */
  glass?: number;
  glow?: number;
}


/** Окно на стене: центр в начале координат, наружу — +z (ставить на поверхность стены). */
export function windowPart(o: WindowOpts): THREE.Group {
  const g = new THREE.Group();
  const { w, h } = o;
  const lit = o.lit ?? 0.8;
  const glassMat = toon(o.glass ?? 0xffd890, { emissive: o.glow ?? 0xffa040, emissiveIntensity: lit });
  const glass = new THREE.Mesh(G.box(w, h, 0.04), glassMat);
  g.add(glass);
  if (o.arch) {
    const top = new THREE.Mesh(halfDisc(w / 2, 0.04), glassMat);
    top.position.y = h / 2;
    g.add(top);
    g.add(part(archRing(w / 2 + 0.04, 0.05), o.stone ?? o.frame, { pos: [0, h / 2, 0.04], outline: false }));
  }
  const fw = 0.07;
  const wood = woodTex();
  // Рама
  for (const s of [-1, 1]) g.add(part(G.box(fw, h + fw, 0.1), o.frame, { pos: [s * (w / 2 + fw / 2 - 0.01), 0, 0.03], outline: false, map: wood }));
  if (!o.arch) g.add(part(G.box(w + fw * 2, fw, 0.1), o.frame, { pos: [0, h / 2 + fw / 2 - 0.01, 0.03], outline: false, map: wood }));
  // Переплёт
  if (fine()) {
    g.add(part(G.box(0.035, h, 0.06), o.frame, { pos: [0, 0, 0.03], outline: false }));
    g.add(part(G.box(w, 0.035, 0.06), o.frame, { pos: [0, h * 0.1, 0.03], outline: false }));
  }
  // Подоконник и перемычка
  const sillCol = o.stone ?? o.frame;
  g.add(part(G.box(w + 0.2, 0.07, 0.18), sillCol, { pos: [0, -h / 2 - 0.04, 0.07], outline: false, map: o.stone ? ashlarTex() : wood }));
  if (!o.arch) g.add(part(G.box(w + 0.24, 0.1, 0.12), sillCol, { pos: [0, h / 2 + 0.08, 0.04], outline: false, map: o.stone ? ashlarTex() : wood }));
  // Ставни, чуть приоткрытые
  if (o.shutter !== undefined) {
    for (const s of [-1, 1]) {
      const sh = new THREE.Group();
      sh.add(part(wbox(w / 2, h, 0.04, 0.8), o.shutter, { pos: [s * w * 0.25, 0, 0], map: boardTex(), outline: false }));
      if (fine()) sh.add(part(G.box(0.03, h * 0.9, 0.02), o.frame, { pos: [s * w * 0.25, 0, 0.03], rot: [0, 0, s * 0.55], outline: false }));
      sh.position.set(s * (w / 2 + fw), 0, 0.06);
      sh.rotation.y = s * 0.35;
      g.add(sh);
    }
  }
  // Ящик с цветами
  if (o.flowers) {
    g.add(part(wbox(w + 0.1, 0.14, 0.18, 0.8), o.frame, { pos: [0, -h / 2 - 0.15, 0.14], map: boardTex(), outline: false }));
    const seed = flowerBox++ % 5;
    g.add(part(cached(`wflow|${k3(w)}|${seed}`, () => boxFlowers(w + 0.02, seed)), 0xffffff, { pos: [0, -h / 2 - 0.08, 0.16], vertexColors: true, outline: false }));
  }
  return g;
}

export interface DoorOpts {
  w: number;
  h: number;
  leaf: number;
  frame: number;
  /** Каменный портал (цвет). */
  stone?: number;
  arch?: boolean;
  /** Ступень у входа. */
  step?: number;
  /** Навес над дверью (цвет черепицы). */
  awning?: number;
  /** Фонарь у двери. */
  lamp?: boolean;
}

/** Дверь: низ по центру в начале координат, наружу — +z. */
export function doorPart(o: DoorOpts): THREE.Group {
  const g = new THREE.Group();
  const { w, h } = o;
  const wood = woodTex();
  const body = o.arch ? h - w / 2 : h;
  g.add(part(wbox(w, body, 0.08, 1.2), o.leaf, { pos: [0, body / 2, 0], map: wood, outline: false }));
  if (o.arch) g.add(part(halfDisc(w / 2, 0.08), o.leaf, { pos: [0, body, 0], map: wood, outline: false }));
  // Петли-полосы и кольцо
  for (const y of [body * 0.22, body * 0.78]) g.add(part(G.box(w * 0.75, 0.05, 0.02), IRON, { pos: [-w * 0.1, y, 0.05], metal: 0.7, outline: false }));
  g.add(part(G.torus(0.05, 0.012, Math.PI * 2, 4, 10), IRON, { pos: [w * 0.28, body * 0.5, 0.06], metal: 0.8, outline: false }));
  // Косяки и перемычка
  const fc = o.stone ?? o.frame;
  const fm = o.stone ? ashlarTex() : wood;
  for (const s of [-1, 1]) g.add(part(wbox(0.12, body + 0.06, 0.16, 1), fc, { pos: [s * (w / 2 + 0.06), (body + 0.06) / 2, 0.03], map: fm, outline: false }));
  if (o.arch) g.add(part(archRing(w / 2 + 0.06, 0.07), fc, { pos: [0, body, 0.04], outline: false }));
  else g.add(part(wbox(w + 0.34, 0.14, 0.18, 1), fc, { pos: [0, h + 0.07, 0.04], map: fm, outline: false }));
  if (o.step !== undefined) {
    g.add(part(wbox(w + 0.5, 0.12, 0.4, 1), o.step, { pos: [0, 0.06, 0.22], map: ashlarTex(), outline: false }));
  }
  if (o.awning !== undefined) {
    const aw = gableRoof(w + 0.5, 0.35, 0.55, { color: o.awning, ov: 0.08, thick: 0.05, tile: 0.8, edge: TIMBER });
    aw.position.set(0, h + 0.18, 0.3);
    g.add(aw);
    for (const s of [-1, 1]) g.add(part(G.box(0.05, 0.05, 0.5), TIMBER, { pos: [s * (w / 2 + 0.1), h + 0.08, 0.22], rot: [0.5, 0, 0], outline: false }));
  }
  if (o.lamp) {
    g.add(part(G.box(0.04, 0.04, 0.22), IRON, { pos: [w / 2 + 0.3, h * 0.82, 0.12], metal: 0.7, outline: false }));
    const l = lanternHead();
    l.scale.setScalar(0.8);
    l.position.set(w / 2 + 0.3, h * 0.82 - 0.2, 0.24);
    g.add(l);
  }
  return g;
}

/** Каменная или кирпичная труба: ствол, пояски, колпак и горшки сверху. Низ — y = 0. */
export function chimney(w: number, h: number, color: number): THREE.Group {
  const g = new THREE.Group();
  const st = ashlarTex();
  g.add(part(wbox(w, h, w, 1.2), color, { pos: [0, h / 2, 0], map: st }));
  g.add(part(wbox(w + 0.12, 0.1, w + 0.12, 1.2), 0x6a625a, { pos: [0, h - 0.05, 0], map: st, outline: false }));
  g.add(part(wbox(w + 0.08, 0.08, w + 0.08, 1.2), 0x6a625a, { pos: [0, h * 0.55, 0], map: st, outline: false }));
  for (const x of fine() ? [-w * 0.22, w * 0.22] : [0]) g.add(part(G.cyl(0.07, 0.09, 0.22, 8), 0xa0583a, { pos: [x, h + 0.11, 0], outline: false }));
  return g;
}

/** Угловые камни-рустовка по вертикальному ребру высотой h (низ — y0), выступают по x и z. */
export function quoins(g: THREE.Group, x: number, z: number, y0: number, h: number, sx: number, sz: number, color: number) {
  if (!fine()) return;
  const n = Math.max(2, Math.round(h / 0.32));
  const st = ashlarTex();
  for (let i = 0; i < n; i++) {
    const long = i % 2 === 0;
    const y = y0 + (i + 0.5) * (h / n);
    g.add(part(wbox(long ? 0.42 : 0.24, h / n - 0.03, 0.08, 1), color, { pos: [x - sx * (long ? 0.21 : 0.12), y, z + sz * 0.02], map: st, outline: false }));
    g.add(part(wbox(0.08, h / n - 0.03, long ? 0.24 : 0.42, 1), color, { pos: [x + sx * 0.02, y, z - sz * (long ? 0.12 : 0.21)], map: st, outline: false }));
  }
}

/** Фахверк по фасаду шириной w, высотой h (низ — y = 0), смотрящему в +z: обвязка, стойки, раскосы. */
export function halfTimber(w: number, h: number, skip: [number, number][] = []): THREE.Group {
  const g = new THREE.Group();
  const wood = woodTex();
  const b = 0.1;
  const z = 0.02;
  g.add(part(G.box(w + 0.04, b, 0.06), TIMBER, { pos: [0, b / 2, z], map: wood, outline: false }));
  g.add(part(G.box(w + 0.04, b, 0.06), TIMBER, { pos: [0, h - b / 2, z], map: wood, outline: false }));
  const bays = Math.max(2, Math.round(w / 0.8));
  const bw = w / bays;
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + i * bw;
    const xx = i === 0 ? x + b / 2 : i === bays ? x - b / 2 : x;
    if (skip.some(([a, c]) => xx > a && xx < c)) continue;
    g.add(part(G.box(b, h, 0.06), TIMBER, { pos: [xx, h / 2, z], map: wood, outline: false }));
  }
  // Ригель посередине и раскосы в крайних пролётах
  for (let i = 0; i < bays; i++) {
    const x0 = -w / 2 + i * bw;
    const xc = x0 + bw / 2;
    if (skip.some(([a, c]) => xc > a - bw / 2 && xc < c + bw / 2)) continue;
    g.add(part(G.box(bw, b * 0.8, 0.055), TIMBER, { pos: [xc, h * 0.45, z], map: wood, outline: false }));
    if (i === 0 || i === bays - 1) {
      const dh = h * 0.45;
      const len = Math.hypot(bw, dh);
      const s = i === 0 ? 1 : -1;
      g.add(part(G.box(b * 0.8, len, 0.05), TIMBER, { pos: [xc, h * 0.45 + dh / 2, z], rot: [0, 0, s * Math.atan2(bw, dh)], map: wood, outline: false }));
      g.add(part(G.box(b * 0.8, len, 0.05), TIMBER, { pos: [xc, dh / 2, z], rot: [0, 0, -s * Math.atan2(bw, dh)], map: wood, outline: false }));
    }
  }
  return g;
}

/**
 * Участок кольцевой стены: от угла a0 до a1, между радиусами r0 (внутри) и r1 (снаружи), высота h.
 * Развёртка в метрах: камни одного размера по всей длине.
 */
export function arcWallGeo(r0: number, r1: number, h: number, a0: number, a1: number, tile = 2, y0 = 0): THREE.BufferGeometry {
  return cached(`arcw|${k3(r0, r1, h, a0, a1, tile, y0)}`, () => {
    const n = Math.max(4, Math.round(((a1 - a0) * r1) / 0.8));
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const quad = (pts: [number, number, number][], uvs: [number, number][]) => {
      const b = pos.length / 3;
      for (const p of pts) pos.push(...p);
      for (const u of uvs) uv.push(...u);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const P = (a: number, r: number, y: number): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
    for (let i = 0; i < n; i++) {
      const aa = a0 + ((a1 - a0) * i) / n;
      const ab = a0 + ((a1 - a0) * (i + 1)) / n;
      const ua = (r: number) => (aa * r) / tile;
      const ub = (r: number) => (ab * r) / tile;
      const v0 = y0 / tile;
      const v1 = (y0 + h) / tile;
      // Наружная грань (нормаль наружу)
      quad([P(aa, r1, y0), P(aa, r1, y0 + h), P(ab, r1, y0 + h), P(ab, r1, y0)], [[ua(r1), v0], [ua(r1), v1], [ub(r1), v1], [ub(r1), v0]]);
      // Внутренняя
      quad([P(aa, r0, y0), P(ab, r0, y0), P(ab, r0, y0 + h), P(aa, r0, y0 + h)], [[ua(r0), v0], [ub(r0), v0], [ub(r0), v1], [ua(r0), v1]]);
      // Верх
      quad([P(aa, r0, y0 + h), P(ab, r0, y0 + h), P(ab, r1, y0 + h), P(aa, r1, y0 + h)], [[ua(r0), 0], [ub(r0), 0], [ub(r1), (r1 - r0) / tile], [ua(r1), (r1 - r0) / tile]]);
      // Низ — только у поднятых над землёй: иначе снизу карниз и парапет просвечивают
      if (y0 > 0) quad([P(aa, r1, y0), P(ab, r1, y0), P(ab, r0, y0), P(aa, r0, y0)], [[ua(r1), (r1 - r0) / tile], [ub(r1), (r1 - r0) / tile], [ub(r0), 0], [ua(r0), 0]]);
    }
    // Торцы
    for (const [a, s] of [[a0, -1], [a1, 1]] as const) {
      const pts: [number, number, number][] = [P(a, r0, y0), P(a, r0, y0 + h), P(a, r1, y0 + h), P(a, r1, y0)];
      if (s < 0) pts.reverse();
      quad(pts, [[0, 0], [0, h / tile], [(r1 - r0) / tile, h / tile], [(r1 - r0) / tile, 0]]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Бойница: тёмная щель в каменной раме. Плоскость стены — z = 0, наружу — +z. */
export function loophole(color: number): THREE.Group {
  const g = new THREE.Group(), st = ashlarTex();
  g.add(part(G.box(0.1, 0.56, 0.02), 0x1c1a18, { outline: false }));
  for (const s of [-1, 1]) {
    g.add(part(wbox(0.1, 0.6, 0.09, 1), color, { pos: [s * 0.1, 0, 0.01], map: st, outline: false }));
    g.add(part(wbox(s > 0 ? 0.38 : 0.44, 0.11, 0.13, 1), color, { pos: [0, s * 0.35, 0.015], map: st, outline: false }));
  }
  return g;
}

export interface TowerOpts {
  /** Радиус у основания. */
  r: number;
  h: number;
  color: number;
  /** Крыша: нет (открытая площадка), на столбах (видно стрелка) или конус прямо на парапете. */
  roof: 'none' | 'posts' | 'cone';
  roofColor?: number;
  /** Цвет флага на шпиле (если есть). */
  flag?: number;
  /** Сколько бойниц по кругу. */
  slits?: number;
}

/**
 * Круглая каменная башня: цоколь с откосом, сужающийся ствол, бойницы, пояс консолей-машикулей,
 * парапет с зубцами, крыша. Низ — y = 0. Возвращает группу и высоту площадки (где стоит стрелок).
 */
export function roundTower(o: TowerOpts): { g: THREE.Group; top: number; roofTop: number } {
  const g = new THREE.Group();
  const st = ashlarTex();
  const { r, h } = o;
  const rt = r * 0.9;
  const n = fine() ? 26 : 14;
  // Цоколь с откосом
  g.add(part(wcyl(r * 1.04, r * 1.2, 0.9, n, 2), shadeHex(o.color, 0.85), { pos: [0, 0.45, 0], map: st }));
  g.add(part(wcyl(rt, r * 1.02, h - 0.9, n, 2), o.color, { pos: [0, 0.9 + (h - 0.9) / 2, 0], map: st }));
  // Пояски
  g.add(part(G.torus(r * 1.03, 0.06, Math.PI * 2, 4, 20), shadeHex(o.color, 0.8), { pos: [0, 0.9, 0], rot: [Math.PI / 2, 0, 0], outline: false }));
  // Бойницы
  const slits = o.slits ?? 4;
  for (let i = 0; i < slits; i++) {
    const a = (i / slits) * Math.PI * 2 + 0.4;
    for (const y of h > 4 ? [h * 0.38, h * 0.7] : [h * 0.55]) {
      const rr = THREE.MathUtils.lerp(r * 1.02, rt, (y - 0.9) / (h - 0.9));
      const l = loophole(shadeHex(o.color, 1.08));
      l.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
      l.rotation.y = -a + Math.PI / 2;
      g.add(l);
    }
  }
  // Консоли под парапетом
  const pr = rt + 0.22;
  const cn = fine() ? 16 : 10;
  for (let i = 0; i < cn; i++) {
    const a = (i / cn) * Math.PI * 2;
    g.add(part(wbox(0.16, 0.36, 0.3, 1), shadeHex(o.color, 0.9), { pos: [Math.cos(a) * (rt + 0.08), h - 0.1, Math.sin(a) * (rt + 0.08)], rot: [0, -a + Math.PI / 2, 0], map: st, outline: false }));
  }
  // Площадка и парапет
  g.add(part(wcyl(pr, pr - 0.05, 0.22, n, 2), shadeHex(o.color, 0.92), { pos: [0, h + 0.11, 0], map: st }));
  const top = h + 0.22;
  g.add(part(arcWallGeo(pr - 0.2, pr, 0.45, 0, Math.PI * 2, 2), o.color, { pos: [0, top, 0], map: st, outline: false }));
  const mn = fine() ? 12 : 8;
  for (let i = 0; i < mn; i++) {
    const a = (i / mn) * Math.PI * 2;
    g.add(part(wbox(0.38, 0.38, 0.22, 1), o.color, { pos: [Math.cos(a) * (pr - 0.1), top + 0.45 + 0.19, Math.sin(a) * (pr - 0.1)], rot: [0, -a + Math.PI / 2, 0], map: st, outline: false }));
  }
  let roofTop = top + 0.85;
  const roofCol = o.roofColor ?? 0x9a3a2a;
  if (o.roof === 'posts' || o.roof === 'cone') {
    const base = o.roof === 'posts' ? top + 1.75 : top + 0.72; // ниже — углы зубцов протыкают черепицу
    if (o.roof === 'posts') for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      g.add(part(G.cyl(0.07, 0.08, base - top, 6), TIMBER, { pos: [Math.cos(a) * (pr - 0.18), (top + base) / 2, Math.sin(a) * (pr - 0.18)], map: woodTex(), outline: false }));
    }
    const rr = pr + 0.3;
    const rh = rr * 1.5;
    g.add(part(coneRoofGeo(rr, rh, 0.3), roofCol, { pos: [0, base, 0], map: shingleTex(), outline: false }));
    // Шпиль с шаром
    g.add(part(G.sphere(0.1, 8, 6), 0xffc93c, { pos: [0, base + rh + 0.02, 0], metal: 0.9, outline: false }));
    g.add(part(G.cone(0.04, 0.4, 6), 0xffc93c, { pos: [0, base + rh + 0.3, 0], metal: 0.9, outline: false }));
    roofTop = base + rh + 0.5;
  }
  return { g, top, roofTop };
}

/** Темнее/светлее цвет (k < 1 — темнее). */
export function shadeHex(hex: number, k: number): number {
  return new THREE.Color(hex).multiplyScalar(k).getHex();
}
