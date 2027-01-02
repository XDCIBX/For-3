import * as THREE from 'three';
import type { HeroClass, Rarity } from '@game/shared';
import { add, gem, PTRIM, RANK, STEEL, type Built, type GearPal } from './equipment';
import { braid, fine, rivetRing } from './details';
import { DETAIL } from './detail';
import { HEADS, type HeadCls } from './realhead';
import { block, lathe, plate, tube } from './forge';
import { FACE, headGeo, hoodGeo, hoodPoint, hoodRim, skinAt, type HoodSpec, idOf } from './face';
import { sheet } from './bodywork';
import { clipTris, featherGeo, furRing, lockBundle, type Grown, type LockSpec } from './garments';
import { braidTex, brocadeTex, chainTex, clothTex, engraveTex, furTex, hairTex, leatherTex, metalTex, plumeTex } from './textures';
import { both, fbm3, horn, sculpt, type Clay } from './sculpt';
import { G, RARITY_HEX, part, toon } from './toon';
import { coin } from './trader';
import { bell, crescent } from './umbra';

/**
 * Головные уборы и причёски. Форму задаёт вид вещи (шлем, капюшон, топфхельм, рогатый шлем, череп зверя, венец),
 * богатство — редкость, а силуэт сверху — класс (`crest`): гребень рыцаря, звёздный шпиль мага, крылья лучника,
 * перья вороньего клинка, оленьи рога призывателя, волчьи уши с гривой, бараньи рога гнома. Поэтому один и тот же шлем
 * на разных героях не выглядит одинаково.
 *
 * Оси головы: лицо в +z, глаза на y ≈ 0,03, брови ≈ 0,15, макушка ≈ 0,45, полуширина ≈ 0,36.
 */

type V3 = [number, number, number];
type Mat = { metal?: number; rough?: number; map?: THREE.Texture };

export interface HeadOpts {
  cls?: HeroClass;
  color?: number;
  pal?: GearPal;
}

const lod = (a: number, b: number, c: number) => (DETAIL.level === 1 ? a : DETAIL.level === 2 ? b : c);
const hash = (i: number) => {
  const v = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();

// ============================================================ Причёски

/** Скальп: волосы плотной шапкой, линия роста — овал вокруг лица. */
const SCALP: HoodSpec = { r: [0.394, 0.488, 0.466], w: 0.31, top: 0.285, bot: 0.62, folds: 0.004 };

/** Прядь вдоль черепа: от линии роста (угол a) к затылку; lift — отрыв от головы к кончику, sweep — занос вбок. */
function flow(a: number, k0: number, k1: number, lift: number, sweep: number, w: number, thick = 0.6, o: HoodSpec = SCALP): LockSpec {
  const pts: V3[] = [];
  const v = new THREE.Vector3();
  let mid: V3 = [0, 1, 0];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    hoodPoint(o, a + sweep * t, k0 + (k1 - k0) * t, v);
    const n = new THREE.Vector3(v.x / o.r[0] ** 2, v.y / o.r[1] ** 2, v.z / o.r[2] ** 2).normalize();
    v.addScaledVector(n, 0.012 + lift * t * t);
    pts.push([v.x, v.y, v.z]);
    if (i === 2) mid = [n.x, n.y, n.z];
  }
  return { pts, facing: mid, w: w * 1.15, thick: thick * 0.55, root: k0 < 0.1 ? 0.75 : undefined };
}

/** Прядь на затылке: от макушки вниз по черепу, кончик у шеи. a — от середины затылка вбок, y1 — докуда. */
function fall(a: number, y0: number, y1: number, lift: number, w: number, flip = 0): LockSpec {
  const pts: V3[] = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const y = y0 + (y1 - y0) * t;
    const e = Math.sqrt(Math.max(0.05, 1 - (Math.max(y, y * 0.45) / 0.488) ** 2));
    const k = e + lift * t + (i === 4 ? flip : 0);
    pts.push([Math.sin(a) * 0.4 * k, y, -Math.cos(a) * 0.472 * k * (y < 0 ? 1 + y * 0.22 : 1)]);
  }
  return { pts, facing: [Math.sin(a), 0.25, -Math.cos(a)], w, thick: 0.4 };
}

/** На сколько прядок распускать волосы: у настоящих голов — тонкие. */
/** Как низко растут волосы у висков. */
const LOW: Partial<Record<HeroClass, number>> = { warrior: -0.1, mage: -0.15, dwarf: 0.02 };
const FRAY = (cls: string) => (HEADS[cls as HeadCls] ? 6 : 0);

/** Высота линии роста волос на долготе phi (та же, что у шапки `scalp`). */
const growth = (phi: number, low: number, front: number) => front + (low - front) * THREE.MathUtils.smoothstep(Math.abs(phi), 0.75, 1.5) - 0.1 * THREE.MathUtils.smoothstep(Math.abs(phi), 1.9, 2.8);
/** Волосы это или лицо: для прядок настоящих голов. */
const grownBy = (low: number, front: number): Grown => (x, y, z) => y - growth(Math.atan2(x, z + 0.01), low, front);
/** Пушок по линии роста: короткие тонкие пряди лежат назад и закрывают край шапки — лоб и виски без резкой границы. */
function hairline(cls: keyof typeof FACE, low: number, front: number, to = 1.62): LockSpec[] {
  const n = fine() ? 44 : 20;
  const out: LockSpec[] = [];
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < n; i++) {
      const phi = ((i + row * 0.5) / (n - 1) - 0.5) * 2 * to;
      const j = hash(i + row * 57);
      const y = growth(phi, low, front) + (HEADS[cls as HeadCls] ? 0.002 : -0.02) + row * 0.022 + (j - 0.5) * 0.014;
      const sd = THREE.MathUtils.smoothstep(Math.abs(phi), 0.35, 1.2);
      const s = Math.sign(phi) || 1;
      const at = (dp: number, dy: number, o: number): V3 => {
        const { p, n: nr } = skinAt(cls, phi + s * dp, Math.min(0.44, y + dy));
        return [p.x + nr.x * o, p.y + nr.y * o, p.z + nr.z * o];
      };
      const { n: nm } = skinAt(cls, phi, y);
      out.push({ pts: [at(0, 0, -0.008), at(0.03 + 0.09 * sd, 0.05 - 0.035 * sd, 0.02), at(0.06 + 0.2 * sd, 0.1 - 0.075 * sd, 0.034), at(0.1 + 0.34 * sd, 0.15 - 0.125 * sd, 0.036)], facing: [nm.x, nm.y, nm.z], w: 0.026 + j * 0.008, thick: 0.4, root: HEADS[cls as HeadCls] ? 0.12 : 0.8 });
    }
  return out;
}

const scalpCache = new Map<string, THREE.BufferGeometry>();
/** Волосы плотной шапкой по черепу героя: за линией роста поверхность приподнята, перед ней — утоплена под кожу. */
function scalp(H: THREE.Object3D, cls: keyof typeof FACE, col: number, low = -0.12, front = 0.3) {
  const key = `${DETAIL.level}|${idOf(cls)}|${low}|${front}`;
  let g = scalpCache.get(key);
  if (!g && HEADS[cls as HeadCls]) {
    // Настоящая голова: сетка идёт от линии роста волос к макушке — край ровный, а пушок по краю нарисован на коже
    const [nu, nv] = [lod(48, 84, 108), lod(8, 14, 18)];
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const phi = (i / nu) * Math.PI * 2 - Math.PI;
        const y0 = growth(phi, low, front) + 0.008 * Math.sin(phi * 37) * Math.sin(phi * 11);
        const t = j / nv;
        // Ближе к макушке — чаще: поверхность там пологая
        const y = y0 + (0.45 - y0) * Math.sin((t * Math.PI) / 2);
        const at = skinAt(cls, phi, Math.min(0.44, y));
        const p = at.p;
        p.addScaledVector(at.n, 0.03 * THREE.MathUtils.smoothstep(t, 0, 0.35) - 0.004);
        if (j === nv) p.set(0, 0.478, -0.02);
        pos.push(p.x, p.y, p.z);
        uv.push((i / nu) * 6, t * 1.6);
        if (i < nu && j < nv) {
          const a = j * (nu + 1) + i;
          idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
        }
      }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    scalpCache.set(key, g);
  }
  if (!g) {
    g = headGeo(cls).clone();
    const P = g.attributes.position;
    const N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)];
      const phi = Math.atan2(Math.abs(x), z);
      const line = growth(phi, low, front);
      const k = THREE.MathUtils.smoothstep(y - line, -0.05, 0.04);
      const o = -0.05 + 0.078 * k;
      P.setXYZ(i, x + N.getX(i) * o, y + N.getY(i) * o, z + N.getZ(i) * o);
    }
    g = clipTris(`scalp|${key}`, g, (x, y, z) => y > low - 0.22 && (z < 0.2 || y > front - 0.08) && (Math.abs(x) > 0.02 || y > -0.4));
    scalpCache.set(key, g);
  }
  H.add(part(g, col, { outline: false, map: hairTex(), rough: 0.75 }));
}

/** Причёска героя без шлема (под венцом, без вещи в слоте) — у каждого своя. */
export function buildHair(cls: HeroClass, H: THREE.Object3D, under = false) {
  if (under) {
    // Под шлемом с открытыми висками — только то, что из-под него видно: виски и затылок
    if (cls !== 'warrior' && cls !== 'archer' && cls !== 'hunter' && cls !== 'summoner') return;
    const C = { warrior: 0x5a3820, archer: 0x6a321a, hunter: 0x1d191f, summoner: 0x57525e }[cls];
    scalp(H, cls, C, -0.12);
    const long = { warrior: 0.2, archer: 0.34, hunter: 0.5, summoner: 0.44 }[cls];
    const k = fine() ? 17 : 9;
    const sp: LockSpec[] = [];
    for (let i = 0; i < k; i++) {
      const a = Math.PI * (0.44 + (i / (k - 1)) * 1.12);
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const L = long * (0.8 + hash(i) * 0.4) * (0.55 + 0.45 * Math.max(0, -z));
      sp.push({ pts: [[x * 0.37, 0.2, z * 0.43], [x * 0.405, 0.04, z * 0.47], [x * 0.4, -0.02 - L * 0.6, z * 0.47], [x * 0.39, -0.04 - L, z * 0.44]], facing: [x, 0, z], w: 0.062, thick: 0.6 });
    }
    H.add(part(lockBundle(`hair|${cls}|under`, sp, FRAY(cls)), C, { outline: false, map: hairTex(), rough: 0.7 }));
    return;
  }
  const hi = fine();
  const L = (key: string, specs: LockSpec[], col: number) => H.add(part(lockBundle(`hair|${idOf(cls as 'warrior')}|${key}`, specs, FRAY(cls), grownBy(LOW[cls] ?? -0.12, 0.3)), col, { outline: false, map: hairTex(), rough: 0.7 }));
  const n = (k: number) => (hi ? k : Math.ceil(k * 0.6));
  switch (cls) {
    case 'warrior': {
      // Короткие русые волосы, зачёсаны набок и назад, на макушке — вихор
      const C = 0x5a3820;
      scalp(H, 'warrior', C, -0.1);
      const a: LockSpec[] = [];
      const b: LockSpec[] = [];
      for (let i = 0; i < n(15); i++) {
        const t = i / (n(15) - 1) - 0.5;
        a.push(flow(t * 2.5, 0.0, 0.5 + hash(i) * 0.15, 0.03 + hash(i + 9) * 0.03, 0.35, 0.05));
        if (i % 2 === 0) b.push(flow(t * 2.1 + 0.05, 0.12, 0.72, 0.045, 0.4, 0.055));
      }
      for (let i = 0; i < n(17); i++) (i % 3 ? a : b).push(fall((i / (n(17) - 1) - 0.5) * 3.3, 0.4 - hash(i) * 0.08, -0.17 - hash(i + 3) * 0.06, 0.05, 0.062, -0.02));
      for (let i = 0; i < n(13); i++) (i % 2 ? a : b).push(fall((i / (n(13) - 1) - 0.5) * 2.9, 0.16, -0.27 - hash(i + 8) * 0.06, 0.07, 0.056, -0.06));
      a.push(...hairline('warrior', -0.1, 0.3));
      // Чёлка-вихор надо лбом
      for (let i = 0; i < 6; i++) {
        const x = -0.16 + i * 0.055;
        b.push({ pts: [[x, 0.31, 0.3], [x + 0.03, 0.4 + 0.02 * Math.sin(i), 0.36], [x + 0.1, 0.43, 0.27], [x + 0.17, 0.42, 0.12]], facing: [0.1, 0.7, 0.7], w: 0.05, thick: 0.5 });
      }
      L('a', a, C);
      L('b', b, 0x77502e);
      break;
    }
    case 'mage': {
      // Белые волосы на пробор; длинные пряди сзади уже есть у модели
      const C = 0xe8e4dc;
      scalp(H, 'mage', C, -0.15);
      const a: LockSpec[] = [];
      for (const s of [-1, 1]) for (let i = 0; i < n(10); i++) a.push(flow(s * (0.06 + i * 0.13), 0.02, 0.8, 0.02 + hash(i + s) * 0.03, s * 0.75, 0.055, 0.5));
      for (let i = 0; i < n(15); i++) a.push(fall((i / (n(15) - 1) - 0.5) * 3.2, 0.45, 0.02, 0.05, 0.075));
      a.push(...hairline('mage', -0.15, 0.3));
      L('a', a, 0xfaf7f0);
      break;
    }
    case 'archer': {
      // Каштановые волосы, растрёпанные ветром, хвост на затылке и тонкая косичка с пером
      const C = 0x6a321a;
      scalp(H, 'archer', C, -0.12);
      const a: LockSpec[] = [];
      const b: LockSpec[] = [];
      for (let i = 0; i < n(17); i++) {
        const t = i / (n(17) - 1) - 0.5;
        (i % 3 ? a : b).push(flow(t * 2.9, 0.02, 0.62 + hash(i) * 0.2, 0.035 + hash(i + 4) * 0.045, t * 0.4 + 0.12, 0.055, 0.7));
      }
      for (let i = 0; i < n(12); i++) a.push(flow((i / (n(12) - 1) - 0.5) * 4.6, 0.4, 0.92, 0.03, 0, 0.06));
      a.push(...hairline('archer', -0.12, 0.3));
      for (let i = 0; i < 9; i++) {
        const an = (i / 9) * Math.PI * 2;
        const [dx, dy] = [Math.cos(an) * 0.05, Math.sin(an) * 0.05];
        a.push({ pts: [[dx, 0.12 + dy, -0.45], [dx * 1.8, 0.14 + dy * 1.4, -0.58], [dx * 1.6 + 0.02, -0.02 + dy, -0.68], [dx + 0.04, -0.26 - (i % 3) * 0.05, -0.66]], facing: [dx * 10, dy * 10, -0.4], w: 0.045, thick: 0.8 });
      }
      L('a', a, C);
      L('b', b, 0x96502a);
      H.add(part(G.torus(0.062, 0.02, Math.PI * 2, 6, 14), 0x3f7a35, { pos: [0, 0.12, -0.48], outline: false, map: leatherTex() }));
      break;
    }
    case 'summoner': {
      // Седые дреды с костяными бусинами, откинуты назад
      const C = 0x57525e;
      scalp(H, 'summoner', C, -0.12);
      L('h', hairline('summoner', -0.12, 0.3), C);
      const cnt = n(16);
      for (let i = 0; i < cnt; i++) {
        const a = (i / (cnt - 1) - 0.5) * 3.1;
        const f = flow(a, 0.03, 0.9, 0.03 + hash(i) * 0.05, a * 0.08, 0.05);
        const e = f.pts[f.pts.length - 1];
        const len = 0.24 + hash(i + 30) * 0.22;
        const p: V3[] = [...f.pts, [e[0] * 1.12, e[1] - len * 0.6, e[2] - 0.05], [e[0] * 1.2, e[1] - len, e[2] - 0.01]];
        H.add(part(tube(`dread${i}|${cnt}`, p, 0.032, 0.014, 6, 16), i % 3 ? C : 0x8b8592, { outline: false, map: hairTex(), rough: 0.9 }));
        if (hi && i % 2 === 0) H.add(part(G.cyl(0.03, 0.03, 0.04, 8), i % 4 ? 0xe6dcc4 : 0x9a58d8, { pos: p[p.length - 2], outline: false }));
      }
      break;
    }
    case 'dwarf': {
      // Рыжий ирокез, бритые виски, косы остаются
      const C = 0xc85a2a;
      scalp(H, 'dwarf', 0xa04a24, 0.02);
      const a: LockSpec[] = [];
      const b: LockSpec[] = [];
      for (let i = 0; i < n(15); i++) {
        const t = i / (n(15) - 1);
        const th = -0.62 + t * 1.75;
        for (const s of [-1, 0, 1]) {
          const [y, z] = [Math.cos(th) * 0.46, -Math.sin(th) * 0.44];
          const up = 0.2 - Math.abs(t - 0.35) * 0.12;
          (s ? a : b).push({ pts: [[s * 0.055, y, z], [s * 0.05, y + Math.cos(th) * up * 0.7, z - Math.sin(th) * up * 0.7 - 0.02], [s * 0.02, y + Math.cos(th) * up, z - Math.sin(th) * up - 0.12]], facing: [s || 0.4, 0.2, 0], w: 0.06, thick: 0.7 });
        }
      }
      L('a', a, C);
      L('b', b, 0xe07a38);
      break;
    }
    case 'hunter':
      hunterHair(H);
      break;
    case 'werewolf':
      break;
  }
}

/** Чёрные волосы вороньего клинка: зачёс назад слоями, вихры, пряди на лоб. */
export function hunterHair(H: THREE.Object3D) {
  const C = 0x1d191f;
  scalp(H, 'hunter', C, -0.13);
  const a: LockSpec[] = [];
  const b: LockSpec[] = [];
  const cnt = fine() ? 19 : 10;
  for (let i = 0; i < cnt; i++) {
    const t = i / (cnt - 1) - 0.5;
    a.push(flow(t * 2.8, -0.03, 0.85, 0.022 + hash(i) * 0.03, t * 0.15 + 0.04 * Math.sin(i * 2.1), 0.056, 0.75));
    if (i % 2) b.push(flow(t * 2.0 + 0.05 * Math.sin(i), 0.04 + 0.08 * hash(i), 0.7, 0.045 + hash(i + 5) * 0.05, t * 0.2, 0.052, 0.9));
  }
  a.push(...hairline('hunter', -0.13, 0.3));
  // Виски: пряди от линии роста назад, за ухо, и вниз — край волос мягкий, а не срезанный
  for (const s of [-1, 1])
    for (let i = 0; i < (fine() ? 8 : 4); i++) {
      const y = 0.27 - i * 0.045;
      const j = hash(i * 3 + s + 7);
      // Настоящая голова: корень — ровно на линии роста, на коже
      let root: V3 = [s * (0.255 + i * 0.012), y, 0.235 - i * 0.016];
      if (HEADS.hunter) {
        let [p0, p1] = [0.7, 1.6];
        for (let q = 0; q < 12; q++) growth((p0 + p1) / 2, -0.13, 0.3) > y - 0.03 ? (p0 = (p0 + p1) / 2) : (p1 = (p0 + p1) / 2);
        const at = skinAt('hunter', s * (p0 + 0.03), y - 0.02).p;
        root = [at.x, at.y, at.z];
      }
      a.push({ pts: [root, [s * 0.365, y - 0.025, 0.09], [s * (0.395 + j * 0.012), y - 0.08, -0.1], [s * 0.36, y - 0.16 - j * 0.05, -0.29]], facing: [s, 0.12, 0.25], w: 0.05, thick: 0.6 });
    }
  // Затылок: длинные пряди до плеч
  for (let i = 0; i < (fine() ? 13 : 7); i++) {
    const t = i / (fine() ? 12 : 6) - 0.5;
    const x = t * 0.66;
    const z = -0.4 + t * t * 0.5;
    a.push({ pts: [[x * 0.8, 0.14, z - 0.05], [x, -0.12, z - 0.08], [x * 1.08, -0.34, z - 0.06], [x * 1.14, -0.52 - hash(i) * 0.14, z + 0.0]], facing: [t * 1.6, 0, -1], w: 0.06, thick: 0.6 });
  }
  // Пряди, упавшие на лоб и виски
  for (const [x, dx, y] of [[-0.12, -0.07, 0.06], [-0.05, -0.05, 0.13], [0.13, 0.08, 0.08]] as const) b.push({ pts: [[x, 0.33, 0.29], [x + dx * 0.4, 0.3, 0.385], [x + dx * 1.1, y + 0.08, 0.41], [x + dx * 1.5, y, 0.4]], facing: [0, 0.3, 1], w: 0.03, thick: 0.5 });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.push({ pts: [[s * 0.33, 0.2, 0.14 - i * 0.07], [s * 0.4, 0.04, 0.13 - i * 0.08], [s * 0.39, -0.16 - hash(i) * 0.1, 0.12 - i * 0.08]], facing: [s, 0, 0.3], w: 0.045, thick: 0.6 });
  H.add(part(lockBundle(`dhA${cnt}|${idOf('hunter')}`, a, FRAY('hunter'), grownBy(-0.13, 0.3)), C, { outline: false, map: hairTex(), rough: 0.55 }));
  H.add(part(lockBundle(`dhB${cnt}|${idOf('hunter')}`, b, FRAY('hunter'), grownBy(-0.13, 0.3)), 0x3b3242, { outline: false, map: hairTex(), rough: 0.55 }));
}

// ============================================================ Гребни классов

/** Навершие в стиле класса. k — размер, y — высота макушки шлема. */
/** Точки рога, уменьшенного в k раз от его основания: отростки и кольца остаются на месте при любом размере. */
const grow = (o: V3, k: number, s: number) => (x: number, y: number, z: number): V3 => [s * (o[0] + (x - o[0]) * k), o[1] + (y - o[1]) * k, o[2] + (z - o[2]) * k];

function crest(cls: HeroClass | undefined, g: THREE.Group, out: Built, r: Rarity, steel: number, trim: number, cloth: number, y = 0.53, k = 1) {
  const rank = RANK[r];
  const A = (o: THREE.Object3D) => add(g, out, o);
  const M: Mat = { metal: 0.8, rough: 0.28, map: metalTex() };
  const GT: Mat = { metal: 0.95, rough: 0.26 };
  switch (cls) {
    case 'warrior': {
      // Конский гребень щёткой ото лба к затылку
      const specs: LockSpec[] = [];
      const n = fine() ? 16 : 9;
      for (let i = 0; i < n; i++) {
        const th = -0.75 + (i / (n - 1)) * 2.35;
        const [yy, z] = [Math.cos(th) * y, -Math.sin(th) * 0.47];
        const h = (0.17 + rank * 0.02) * k;
        for (const s of [-1, 1]) specs.push({ pts: [[s * 0.012, yy, z], [s * 0.035, yy + Math.cos(th) * h * 0.7, z - Math.sin(th) * h * 0.7 - 0.02], [s * 0.03, yy + Math.cos(th) * h, z - Math.sin(th) * h - 0.1]], facing: [s, 0.1, 0], w: 0.06, thick: 0.7 });
      }
      A(part(lockBundle(`crestw|${y}|${k}|${rank}|${n}`, specs), rank >= 4 ? 0xff5a2a : rank === 3 ? 0xc0202c : cloth, { outline: false, map: hairTex(), rough: 0.8 }));
      const rail: V3[] = Array.from({ length: 8 }, (_, i) => { const th = -0.8 + (i / 7) * 2.45; return [0, Math.cos(th) * (y + 0.005), -Math.sin(th) * 0.475] as V3; });
      A(part(tube(`crestrail|${y}`, rail, 0.026, 0.026, 6, 22), trim, { outline: false, ...GT }));
      break;
    }
    case 'mage': {
      // Витой шпиль со звездой и кольцом
      A(part(lathe(`crestm|${y}`, [[0.2, y - 0.13], [0.13, y - 0.02], [0.07, y + 0.12 * k], [0.03, y + 0.3 * k], [0.012, y + 0.44 * k]], 12), steel, { outline: false, ...M }));
      for (const [ry, rr] of [[0.0, 0.125], [0.14 * k, 0.062]] as const) A(part(G.torus(rr, 0.013, Math.PI * 2, 5, 18), trim, { pos: [0, y + ry, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
      const star: [number, number][] = Array.from({ length: 16 }, (_, i) => { const q = (i / 16) * Math.PI * 2; const rr = (i % 2 ? 0.035 : i % 4 ? 0.06 : 0.1) * k; return [Math.sin(q) * rr, Math.cos(q) * rr]; });
      A(part(plate(`creststar${k}`, star, 0.022, 0.007), trim, { pos: [0, y + 0.52 * k, 0], outline: false, ...GT }));
      const ring = part(G.torus(0.13 * k, 0.009, Math.PI * 2, 4, 24), rank >= 2 ? RARITY_HEX[r] : trim, { pos: [0, y + 0.52 * k, 0], rot: [1.1, 0.3, 0], outline: false, ...GT });
      A(ring);
      break;
    }
    case 'archer': {
      // Крылья из перьев, отведённые назад
      for (const s of [-1, 1]) {
        const w = new THREE.Group();
        const n = 4 + Math.min(2, rank);
        for (let i = 0; i < n; i++) {
          const f = part(featherGeo((0.42 - i * 0.045) * k, 0.052, 0.12, 5), i % 2 ? cloth : rank >= 3 ? trim : 0xe9e2cc, { outline: false, map: plumeTex(), rough: 0.75, side: THREE.DoubleSide });
          f.position.set(0, -i * 0.035, -i * 0.02);
          f.rotation.set(-0.62 - i * 0.24, s * 1.25, 0);
          w.add(f);
        }
        w.add(part(plate('crestleaf', [[0, 0.09], [0.045, 0.03], [0.035, -0.05], [0, -0.09], [-0.035, -0.05], [-0.045, 0.03]], 0.02, 0.006), trim, { pos: [s * 0.012, -0.03, 0.03], rot: [0, Math.PI / 2, 0], outline: false, ...GT }));
        w.position.set(s * 0.475, 0.2, 0.02);
        w.rotation.set(0, -s * 0.22, -s * 0.22);
        A(w);
      }
      break;
    }
    case 'hunter': {
      // Гребень из вороньих перьев: по два ряда ото лба к затылку, острия назад
      const n = fine() ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const th = -0.35 + t * 1.35;
        for (const s of [-1, 1])
          A(part(featherGeo((0.34 + rank * 0.03 - Math.abs(t - 0.35) * 0.12) * k, 0.05 * k, -0.3, 4), (i + (s > 0 ? 1 : 0)) % 2 ? new THREE.Color(trim).lerp(new THREE.Color(cloth), 0.6).getHex() : rank >= 3 ? 0x1a2036 : shade(cloth, 0.75), {
            pos: [s * 0.045, Math.cos(th) * (y - 0.03), -Math.sin(th) * 0.45],
            rot: [-0.55 - th * 0.85, 0, -s * 0.24],
            outline: false,
            side: THREE.DoubleSide,
            map: plumeTex(),
            rough: 0.42,
            metal: 0.25,
          }));
      }
      const rail: V3[] = Array.from({ length: 8 }, (_, i) => { const th = -0.5 + (i / 7) * 1.7; return [0, Math.cos(th) * (y + 0.005), -Math.sin(th) * 0.475] as V3; });
      A(part(tube(`crestrailh|${y}`, rail, 0.024, 0.02, 6, 20), trim, { outline: false, ...GT }));
      break;
    }
    case 'summoner': {
      // Оленьи рога с подвесками
      const horn = rank >= 4 ? 0x5a2a3a : rank === 3 ? 0xf0dcae : 0xcdbb9a;
      for (const s of [-1, 1]) {
        const at = grow([0.2, 0.4, 0.04], k, s);
        A(part(tube(`cresta${s}${k}`, [at(0.2, 0.4, 0.04), at(0.36, 0.56, 0.0), at(0.5, 0.78, 0.02), at(0.46, 1.0, 0.12)], 0.045, 0.012, 7, 16), horn, { outline: false, rough: 0.7 }));
        for (const [i, [a, b]] of ([[[0.34, 0.54, 0.0], [0.38, 0.71, 0.2]], [[0.46, 0.71, 0.01], [0.66, 0.89, 0.0]], [[0.5, 0.84, 0.03], [0.62, 1.05, -0.06]]] as [V3, V3][]).entries())
          A(part(tube(`crestb${s}${i}${k}`, [at(...a), at(a[0] * 0.4 + b[0] * 0.6, (a[1] + b[1]) / 2 - 0.02, (a[2] + b[2]) / 2), at(...b)], 0.028, 0.006, 6, 8), horn, { outline: false, rough: 0.7 }));
        // Подвески висят на самих отростках
        for (let i = 0; i < (fine() ? 2 : 1); i++) {
          const [x, y, z] = i ? at(0.6, 0.8, 0.004) : at(0.43, 0.65, 0.01);
          A(part(G.cyl(0.004, 0.004, 0.12, 3), 0x3a2a1e, { pos: [x, y - 0.06, z], outline: false }));
          A(part(featherGeo(0.13, 0.028, 0.1, 3), i ? cloth : RARITY_HEX[r], { pos: [x, y - 0.11, z], rot: [Math.PI, 0, 0], outline: false, map: plumeTex(), side: THREE.DoubleSide }));
        }
      }
      break;
    }
    case 'werewolf': {
      // Стальные волчьи уши и грива по хребту
      for (const s of [-1, 1]) {
        const e = new THREE.Group();
        e.add(part(plate('crestear', [[-0.13, 0], [-0.05, 0.22], [0, 0.36], [0.06, 0.22], [0.13, 0]], 0.05, 0.016), steel, { outline: false, ...M }));
        e.add(part(plate('crestearin', [[-0.075, 0.03], [-0.02, 0.18], [0, 0.26], [0.03, 0.18], [0.075, 0.03]], 0.02, 0.006), rank >= 2 ? cloth : 0x4a3a34, { pos: [0, 0, 0.022], outline: false }));
        e.position.set(s * 0.23, 0.36, 0.0);
        e.rotation.set(-0.12, s * 0.3, -s * 0.3);
        A(e);
      }
      const specs: LockSpec[] = [];
      for (let i = 0; i < 12; i++) {
        const th = -0.3 + i * 0.17;
        const [yy, z] = [Math.cos(th) * y, -Math.sin(th) * 0.47];
        for (const s of [-1, 1]) specs.push({ pts: [[s * 0.03, yy, z], [s * 0.09, yy + Math.cos(th) * 0.09, z - Math.sin(th) * 0.09 - 0.06], [s * 0.12, yy + Math.cos(th) * 0.05 - 0.04, z - Math.sin(th) * 0.12 - 0.2]], facing: [s * 0.5, 1, -0.2], w: 0.06, thick: 0.8 });
      }
      A(part(lockBundle(`crestmane|${y}`, specs), rank >= 3 ? 0xe8e0d0 : 0x5a5e64, { outline: false, map: furTex() }));
      break;
    }
    case 'umbra': {
      // Лежащий на боку месяц над макушкой, под рогом — бубенец без язычка; за затылком — горчичная лента с узлом
      const R = (0.15 + rank * 0.014) * k;
      A(part(lathe(`crestu|${y}`, [[0.1, y - 0.06], [0.062, y - 0.012], [0.04, y + 0.02], [0.022, y + 0.055 * k], [0.016, y + 0.09 * k]], 14), steel, { outline: false, ...M }));
      const moon = part(crescent(+R.toFixed(3), 0.03, 0.01), trim, { pos: [0, y + 0.085 * k + R * 0.98, 0], rot: [0, 0, Math.PI / 2], outline: false, ...GT });
      A(moon);
      if (rank >= 2) A(part(crescent(+(R * 0.72).toFixed(3), 0.034, 0.004), rank >= 4 ? 0xff5a2a : 0x6f78b8, { pos: [0, y + 0.085 * k + R * 0.94, 0], rot: [0, 0, Math.PI / 2], outline: false, metal: 0.5, rough: 0.3 }));
      const bl = bell(0.034 * k, rank >= 1 ? trim : 0x9aa0a8);
      bl.position.set(0, y + 0.085 * k + R * 0.98, 0);
      A(bl);
      A(part(tube(`crestub|${R.toFixed(3)}`, [[-R * 0.5, y + 0.085 * k + R * 1.72, 0], [0, y + 0.085 * k + R * 1.5, 0], [0, y + 0.085 * k + R * 1.16, 0]], 0.005, 0.005, 5, 10), 0xe0a72e, { outline: false, rough: 0.9 }));
      // Лента вокруг основания и два конца назад
      A(part(G.torus(0.07, 0.013, Math.PI * 2, 6, 18), 0xe0a72e, { pos: [0, y - 0.012, 0], rot: [Math.PI / 2, 0, 0], outline: false, map: clothTex(), rough: 0.9 }));
      for (const s of [-1, 1]) A(part(sheet(`crestur${s}|${y}|${k}`, 16, 3, (u, v) => [s * (0.02 + 0.1 * u) + (v - 0.5) * 0.055, y - 0.012 - 0.06 * Math.sin(u * 2.4) - 0.2 * u * u, -0.07 - 0.42 * u * k + 0.02 * Math.sin(u * 7 + s)], [1, 3]), s > 0 ? 0xe0a72e : 0xb5761f, { outline: false, side: THREE.DoubleSide, map: clothTex(), rough: 0.9 }));
      break;
    }
    case 'alchemist': {
      // Шлем перегонного куба: медная луковица, лебединая шея назад и вниз в стеклянную колбу; по бокам — латунные вентили
      const CU = rank >= 4 ? 0x5a3038 : rank === 3 ? 0xf0e2c8 : rank === 2 ? 0x7a969a : 0xc07444;
      const CM: Mat = { metal: 0.82, rough: 0.3, map: metalTex() };
      A(part(lathe(`cresta|${y}|${k}`, [[0.14, y - 0.09], [0.112, y - 0.015], [0.09, y + 0.02 * k], [0.12, y + 0.07 * k], [0.128, y + 0.12 * k], [0.104, y + 0.175 * k], [0.058, y + 0.215 * k], [0.036, y + 0.24 * k]], 24), CU, { outline: false, ...CM }));
      for (const [ry, rr] of [[-0.012, 0.116], [0.024 * k, 0.096]] as const) A(part(G.torus(+rr.toFixed(3), 0.011, Math.PI * 2, 6, 26), trim, { pos: [0, y + ry, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
      const neck: V3[] = [[0, y + 0.23 * k, 0], [0, y + 0.31 * k, -0.02 * k], [0, y + 0.345 * k, -0.11 * k], [0, y + 0.29 * k, -0.24 * k], [0, y + 0.16 * k, -0.36 * k], [0, y + 0.04 * k, -0.42 * k]];
      A(part(tube(`crestan|${y}|${k}`, neck, 0.034 * k, 0.017 * k, 10, 34), CU, { outline: false, ...CM }));
      const jar = new THREE.Group();
      const el = [0x6ff0c0, 0x7cd4ff, 0xc98aff, 0xffd060, 0xff6a5a][rank];
      jar.add(part(G.sphere(0.06, 18, 14), shade(el, 0.6), { pos: [0, -0.062, 0], outline: false, emissive: el, emissiveIntensity: 0.5, rough: 0.1 }));
      jar.add(part(lathe('crestjar', [[0.03, -0.014], [0.021, 0.0], [0.021, 0.026], [0.031, 0.034]], 16), 0xe8fff8, { outline: false, side: THREE.DoubleSide, rough: 0.12, metal: 0.15 }));
      jar.add(part(G.torus(0.024, 0.0055, Math.PI * 2, 6, 18), trim, { pos: [0, 0.002, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
      jar.position.set(0, y + 0.03 * k, -0.425 * k);
      jar.scale.setScalar(k);
      A(jar);
      // Хомут держит колбу за затылок шлема
      A(part(tube(`crestah|${y}|${k}`, [[0, y - 0.2, -0.44], [0, y - 0.09, -0.5 * k], [0, y + 0.0 * k, -0.47 * k]], 0.012, 0.01, 6, 12), trim, { outline: false, ...GT }));
      for (const s of [-1, 1]) {
        const v = new THREE.Group();
        v.add(part(G.cyl(0.022, 0.034, 0.05, 12), trim, { rot: [0, 0, -s * Math.PI / 2], outline: false, ...GT }));
        v.add(part(G.torus(0.058 * k, 0.0105, Math.PI * 2, 7, 26), rank >= 1 ? cloth : 0xa83a28, { pos: [s * 0.032, 0, 0], rot: [0, Math.PI / 2, 0], outline: false, metal: 0.4, rough: 0.4 }));
        for (const q of [0.3, 0.3 + Math.PI / 3, 0.3 + (Math.PI * 2) / 3]) v.add(part(G.cyl(0.0062, 0.0062, 0.115 * k, 6), trim, { pos: [s * 0.032, 0, 0], rot: [q, 0, 0], outline: false, ...GT }));
        v.position.set(s * 0.475, 0.16, 0.02);
        v.rotation.z = -s * 0.16;
        A(v);
      }
      if (rank >= 2) A(gem(RARITY_HEX[r], 0.032, [0, y + 0.12 * k, 0.126], out));
      break;
    }
    case 'trader': {
      // Монеты ребром по хребту — крупная надо лбом, к затылку меньше — и страусовое перо за брошью на виске
      const n = fine() ? 6 : 4;
      for (let i = 0; i < n; i++) {
        const q = i / (n - 1);
        const th = -0.42 + q * 1.5;
        const R = (0.118 - Math.abs(q - 0.24) * 0.062 + rank * 0.005) * k;
        const c = coin(+R.toFixed(3), rank >= 3 ? 0xffd24a : trim, fine());
        c.position.set(0, Math.cos(th) * (y + R * 0.55), -Math.sin(th) * (0.475 + R * 0.55));
        c.rotation.y = Math.PI / 2;
        A(c);
      }
      const rail: V3[] = Array.from({ length: 9 }, (_, i) => { const th = -0.62 + (i / 8) * 1.9; return [0, Math.cos(th) * (y + 0.008), -Math.sin(th) * 0.48] as V3; });
      for (const s of [-1, 1]) A(part(tube(`crestcoinrail|${y}|${s}`, rail.map((q) => [s * 0.028, q[1], q[2]]), 0.02, 0.016, 6, 22), trim, { outline: false, ...GT }));
      // Перо: бородки расходятся от стержня во все стороны, к кончику длиннее и мягче
      const at = grow([-0.4, 0.22, 0.14], k, 1);
      const spine = new THREE.CatmullRomCurve3([at(-0.4, 0.22, 0.14), at(-0.5, 0.5, 0.08), at(-0.47, 0.74, -0.16), at(-0.36, 0.76, -0.44), at(-0.3, 0.6, -0.62)].map((v) => new THREE.Vector3(...v)));
      const specs: LockSpec[] = [];
      const m = fine() ? 46 : 20;
      const [T, U, W, P] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < m; i++) {
        const q = 0.1 + 0.9 * (i / (m - 1));
        spine.getPoint(q, P);
        spine.getTangent(q, T);
        U.set(-0.8, 0.2, 0.1).addScaledVector(T, -U.dot(T)).normalize();
        W.crossVectors(T, U).normalize();
        const an = i * 2.4;
        const d = new THREE.Vector3().addScaledVector(U, Math.cos(an) * 0.75).addScaledVector(W, Math.sin(an));
        const len = (0.1 + 0.11 * Math.sin(Math.PI * Math.min(1, q * 0.92))) * k;
        const to = (b: number, c: number, dy: number): V3 => [P.x + d.x * len * b + T.x * len * c, P.y + d.y * len * b + T.y * len * c - dy * len, P.z + d.z * len * b + T.z * len * c];
        specs.push({ pts: [[P.x, P.y, P.z], to(0.55, 0.4, 0), to(0.9, 0.95, 0.12), to(0.95, 1.4, 0.42)], facing: [U.x, U.y + 0.3, U.z], w: 0.05 * k, thick: 0.34 });
      }
      const tint = rank >= 4 ? 0xff9a3a : rank === 3 ? 0x1fa79c : cloth;
      A(part(lockBundle(`crestostrich|${k}|${m}`, specs), tint, { outline: false, map: hairTex(), rough: 0.85 }));
      A(part(tube(`crestquill|${k}`, spine.getPoints(8).slice(0, 7).map((v) => [v.x, v.y, v.z] as V3), 0.012, 0.005, 5, 14), 0xf2e6cc, { outline: false }));
      const pin = coin(0.072, trim, false);
      pin.position.set(-0.425, 0.24, 0.16);
      pin.rotation.y = -1.18;
      A(pin);
      if (rank >= 1) A(gem(RARITY_HEX[r], 0.03, [-0.44, 0.24, 0.168], out));
      break;
    }
    case 'dwarf': {
      // Закрученные бараньи рога и рунная пластина на лбу
      for (const s of [-1, 1]) {
        // Корень рога уходит внутрь шлема, дальше — завиток назад, вниз и вперёд, раскручиваясь наружу
        const p: V3[] = [[s * 0.26, 0.24, 0.02], [s * 0.37, 0.35, 0.0]];
        for (let i = 1; i <= 10; i++) {
          const q = i / 10;
          const an = -0.5 + q * 4.6;
          const rr = 0.2 - q * 0.1;
          p.push([s * (0.42 + q * 0.15), 0.2 + Math.cos(an) * rr, -0.1 - Math.sin(an) * rr]);
        }
        A(part(tube(`crestram${s}`, p, 0.085, 0.018, 9, 30), rank >= 3 ? 0xf0dcae : 0xb8a684, { outline: false, rough: 0.6 }));
        A(part(G.torus(0.09, 0.024, Math.PI * 2, 5, 16), trim, { pos: [s * 0.385, 0.355, -0.005], rot: [0.55, Math.PI / 2 - s * 0.62, 0], outline: false, ...GT }));
      }
      A(part(block(0.17, 0.17, 0.035, 0.012), trim, { pos: [0, 0.28, 0.42], rot: [-0.45, 0, Math.PI / 4], outline: false, ...GT }));
      A(part(block(0.12, 0.12, 0.035, 0.008), cloth, { pos: [0, 0.284, 0.428], rot: [-0.45, 0, Math.PI / 4], outline: false }));
      if (rank >= 1) A(gem(RARITY_HEX[r], 0.035, [0, 0.295, 0.452], out));
      break;
    }
  }
}

// ============================================================ Шлемы

/** Купол по профилю с вырезом для лица (без края-лесенки: сетка мелкая). */
function openDome(key: string, prof: [number, number][], keep: (x: number, y: number, z: number) => boolean, cuts: number[] = []) {
  const rows: [number, number][] = [];
  const n = fine() ? 20 : 12;
  // Профиль [радиус, y] снизу вверх — равномерная выборка
  let len = 0;
  const seg = prof.slice(1).map((p, i) => { const l = Math.hypot(p[0] - prof[i][0], p[1] - prof[i][1]); len += l; return l; });
  for (let i = 0; i <= n; i++) {
    let d = (len * i) / n;
    let j = 0;
    while (j < seg.length - 1 && d > seg[j]) d -= seg[j++];
    const t = Math.min(1, d / seg[j]);
    rows.push([prof[j][0] + (prof[j + 1][0] - prof[j][0]) * t, prof[j][1] + (prof[j + 1][1] - prof[j][1]) * t]);
  }
  // Ряд ровно по краю прорези: иначе вырез идёт по диагоналям сетки — пилой
  for (const y of cuts) {
    const i = rows.findIndex((r) => r[1] > y);
    const [a, b] = [rows[i - 1], rows[i]];
    rows.splice(i, 0, [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y]);
  }
  return clipTris(key, lathe(`${key}L`, rows, fine() ? 48 : 36), keep);
}

/** Черепная крышка хищника с верхней челюстью: полая, садится на голову. Глазницы и ноздри вырезаны, есть скулы, надбровья и гребень. */
function skullCap(): THREE.BufferGeometry {
  return sculpt('skullcap2', (): Clay[] => both([
    { a: [0, 0.2, -0.03], s: [0.468, 0.375, 0.52] },
    { a: [0, 0.38, 0.26], b: [0, 0.262, 0.53], r: 0.18, r2: 0.094, k: 0.12 },
    // Надбровье, переносица, скула до виска, теменной гребень
    { a: [0.1, 0.465, 0.37], b: [0.29, 0.425, 0.27], r: 0.046, r2: 0.04, k: 0.045 },
    { a: [0, 0.5, 0.26], b: [0, 0.372, 0.53], r: 0.062, r2: 0.04, k: 0.06 },
    { a: [0.17, 0.235, 0.46], b: [0.36, 0.23, 0.29], r: 0.045, r2: 0.05, k: 0.04 },
    { a: [0.36, 0.23, 0.29], b: [0.45, 0.21, -0.04], r: 0.05, r2: 0.036, k: 0.04 },
    { a: [0, 0.555, 0.1], b: [0, 0.5, -0.36], r: 0.034, r2: 0.03, k: 0.06 },
    { a: [0.105, 0.21, 0.545], b: [0.1, 0.16, 0.555], r: 0.036, k: 0.03 },
    // Полость для головы, ровный нижний край
    { a: [0, 0.05, -0.02], s: [0.398, 0.455, 0.462], k: 0.01, cut: true },
    { a: [0, -0.29, 0], box: [0.8, 0.42, 0.95], r: 0.02, k: 0.02, cut: true },
    // Глазница, ноздря, височная впадина
    { a: [0.212, 0.352, 0.41], s: [0.088, 0.066, 0.11], rot: [0, 0.35, -0.3], k: 0.022, cut: true, col: 0x3a3028 },
    { a: [0, 0.372, 0.585], s: [0.05, 0.045, 0.075], rot: [0.75, 0, 0], k: 0.02, cut: true, col: 0x2a2220 },
    { a: [0.02, 0.32, 0.63], s: [0.03, 0.03, 0.05], k: 0.02, cut: true, col: 0x2a2220 },
    { a: [0.49, 0.36, 0.13], s: [0.06, 0.07, 0.15], k: 0.05, cut: true },
  ]), {
    cell: 0.019, col: 0xffffff, uv: 2.4, ao: 0.75, reach: 0.07,
    bump: (x, y, z) => fbm3(x * 14, y * 14, z * 14) * 0.004 - 0.008 * Math.max(0, 1 - Math.abs(fbm3(x * 3.2 + 7, y * 3.2, z * 3.2)) * 26),
    paint: (c, x, y, z) => {
      const m = fbm3(x * 5, y * 5, z * 5);
      const crack = Math.max(0, 1 - Math.abs(fbm3(x * 3.2 + 7, y * 3.2, z * 3.2)) * 20);
      c.multiplyScalar(0.96 + 0.16 * m - 0.45 * crack);
      c.lerp(new THREE.Color(0.42, 0.3, 0.17), 0.4 * THREE.MathUtils.smoothstep(m, 0.05, 0.45));
    },
  });
}

export function buildHelmet(g: THREE.Group, tpl: string, r: Rarity, out: Built, color?: number, pal?: GearPal, cls?: HeroClass) {
  const rank = RANK[r];
  const A = (o: THREE.Object3D) => add(g, out, o);
  const steel = pal?.steel ?? STEEL[r];
  const trim = pal?.trim ?? PTRIM[r];
  const cloth = color ?? pal?.cloth ?? { common: 0x7a6a55, rare: 0x2f6aa8, epic: 0x3a2a68, legendary: 0xb02a34, relic: 0x5a0f14 }[r];
  const M: Mat = { metal: 0.78, rough: rank >= 3 ? 0.22 : 0.32, map: metalTex() };
  const GT: Mat = { metal: 0.95, rough: 0.26 };
  const lt = leatherTex();
  const rar = RARITY_HEX[r];
  /** Бармица: кольчужное полотно складками, книзу расходится на плечи, край — зубцами с кантом. */
  const mail = (av: number, lowY = -0.4, topY = 0.07, R0 = 0.462) => {
    const at = (u: number, v: number, o = 0): V3 => {
      const a = av + (Math.PI * 2 - av * 2) * u;
      const low = lowY + 0.03 * Math.abs(Math.cos(a * 7)) - 0.03;
      const y = topY + (low - topY) * v;
      const R = R0 + 0.012 * Math.sin(v * Math.PI) + 0.05 * v * v * v + 0.011 * v * Math.cos(a * 14) + o;
      return [Math.sin(a) * R, y, Math.cos(a) * R * 1.02];
    };
    const k = `${av}|${lowY}|${topY}|${R0}`;
    const MM: Mat = { map: chainTex(), metal: 0.8, rough: 0.45 };
    A(part(sheet(`aventail|${k}`, fine() ? 64 : 30, 7, (u, v) => at(u, v), [9, 1.5]), rank >= 3 ? shade(trim, 0.8) : 0xa0a8b0, { outline: false, side: THREE.DoubleSide, ...MM }));
    if (fine()) for (const e of topY > 0 ? [0, 1] : [1]) A(part(tube(`aventailr|${k}|${e}`, Array.from({ length: 73 }, (_, i) => at(i / 72, e, 0.002)), 0.0085, 0.0085, 4, 76), rank >= 1 ? trim : 0x6a4426, { outline: false, ...(rank >= 1 ? GT : {}) }));
  };

  switch (tpl) {
    case 'helm': {
      if (rank === 0) {
        // Кожаная шапка на меху: клинья со швами, меховой околыш, наушники на завязках
        A(part(G.halfSphere(0.44), 0x8a5a33, { pos: [0, 0.09, -0.01], scale: [1, 0.95, 1.05], outline: false, map: lt }));
        for (let i = 0; i < 3; i++) A(part(G.torus(0.442, 0.009, Math.PI, 4, 18), 0x4a2e1a, { pos: [0, 0.09, -0.01], rot: [0, (i * Math.PI) / 3, 0], scale: [1.02, 0.95, 1], outline: false }));
        const fur: LockSpec[] = [];
        for (let i = 0; i < (fine() ? 26 : 14); i++) {
          const a = (i / (fine() ? 26 : 14)) * Math.PI * 2;
          const [s, c] = [Math.sin(a), Math.cos(a)];
          fur.push({ pts: [[s * 0.42, 0.24, c * 0.44], [s * 0.5, 0.21, c * 0.52], [s * 0.48, 0.1 + hash(i) * 0.03, c * 0.5]], facing: [s, 0.6, c], w: 0.07, thick: 0.9 });
        }
        A(part(lockBundle(`capfur${fine()}`, fur), 0xd8c4a0, { outline: false, map: furTex() }));
        for (const s of [-1, 1]) {
          A(part(plate('capflap', [[-0.12, 0.1], [0.12, 0.1], [0.1, -0.16], [0.02, -0.24], [-0.07, -0.18]], 0.05, 0.015), 0x7a4c2a, { pos: [s * 0.415, -0.02, -0.05], rot: [0, Math.PI / 2, 0], outline: false, map: lt }));
          A(part(tube(`capstr${s}`, [[s * 0.42, -0.24, -0.06], [s * 0.44, -0.36, -0.03], [s * 0.4, -0.46, 0.02]], 0.011, 0.009, 4, 8), 0x3a2414, { outline: false }));
        }
        return;
      }
      if (rank <= 2) {
        // Шлем с открытым лицом: купол с рёбрами, налобный обруч по всей окружности, наносник; у эпического — нащёчники
        const cheek = rank === 2;
        // У купца щёки шире: нащёчники обходят их
        const jowl = cls === 'trader' ? 0.045 : 0;
        const PR: [number, number][] = cheek
          ? [[0.405 + jowl, -0.36], [0.428 + jowl, -0.24], [0.448 + jowl * 0.6, -0.08], [0.456, 0.08], [0.42, 0.28], [0.31, 0.43], [0.15, 0.51], [0, 0.54]]
          : [[0.462, -0.13], [0.455, -0.1], [0.458, 0.08], [0.42, 0.28], [0.31, 0.43], [0.15, 0.51], [0, 0.54]];
        const Rh = (y: number) => {
          const i = Math.max(1, PR.findIndex((q) => q[1] >= y));
          const [a, b] = [PR[i - 1], PR[i]];
          return a[0] + (b[0] - a[0]) * THREE.MathUtils.clamp((y - a[1]) / (b[1] - a[1]), 0, 1);
        };
        // Вырез для лица: от виска вниз, у нащёчников сходится к подбородку плавной дугой
        const av = (y: number) => (cheek ? 0.74 - 0.1 * THREE.MathUtils.smoothstep(-y, 0.0, 0.34) + 0.09 * Math.exp(-(((y + 0.12) / 0.1) ** 2)) : 0.86);
        A(part(openDome(`helm2|${rank}|${jowl}`, PR, (x, y, z) => !(z > 0 && y < 0.215 && Math.abs(Math.atan2(x, z)) < av(y))), steel, { outline: false, side: THREE.DoubleSide, ...M }));
        const rib: V3[] = [[0, 0.24, 0.446], [0, 0.34, 0.392], [0, 0.44, 0.298], [0, 0.515, 0.15], [0, 0.546, 0], [0, 0.515, -0.15], [0, 0.44, -0.298], [0, 0.34, -0.392], [0, 0.22, -0.446]];
        for (let i = 0; i < 2; i++) A(part(tube('helmribx2', rib, 0.017, 0.017, 6, 26, 0.7), trim, { rot: [0, (i * Math.PI) / 2, 0], outline: false, ...GT }));
        A(part(lathe('helmbrow2', [[0.436, 0.195], [0.457, 0.202], [0.459, 0.225], [0.451, 0.255], [0.43, 0.272]], 44), cheek ? cloth : steel, { outline: false, side: THREE.DoubleSide, ...(cheek ? { metal: 0.45, rough: 0.35 } : M) }));
        for (const [y, R] of [[0.2, 0.455], [0.266, 0.442]] as const) A(part(G.torus(R, 0.0105, Math.PI * 2, 6, 48), trim, { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
        if (fine()) A(part(rivetRing(0.459, 18, 0.013, Math.PI * 2, 0.17), trim, { pos: [0, 0.232, 0], outline: false, ...GT }));
        A(part(plate(`nasal2${rank}`, cheek ? [[-0.03, 0.075], [0, 0.1], [0.03, 0.075], [0.022, -0.09], [0.034, -0.14], [0, -0.185], [-0.034, -0.14], [-0.022, -0.09]] : [[-0.036, 0.07], [0, 0.095], [0.036, 0.07], [0.028, -0.15], [0, -0.185], [-0.028, -0.15]], 0.026, 0.009), cheek ? trim : steel, { pos: [0, 0.2, 0.464], rot: [-0.02, 0, 0], outline: false, ...(cheek ? GT : M) }));
        if (cheek) mail(1.3, -0.4, 0.07, 0.462 + jowl * 0.55);
        else mail(0.98, -0.4, -0.1, 0.448);
        // Кант по вырезу и нижнему краю
        const y0 = PR[0][1];
        const edge = (s: number): V3[] => [
          ...Array.from({ length: 13 }, (_, i): V3 => { const y = 0.19 + (y0 - 0.19) * (i / 12); const R = Rh(y) + 0.004; const a = s * av(y); return [Math.sin(a) * R, y, Math.cos(a) * R]; }),
          ...Array.from({ length: 9 }, (_, i): V3 => { const a = s * (av(y0) + 0.05 + (Math.PI - av(y0) - 0.05) * ((i + 1) / 9)); const R = PR[0][0] + 0.004; return [Math.sin(a) * R, y0, Math.cos(a) * R]; }),
        ];
        for (const s of [-1, 1]) A(part(tube(`helmrim2|${rank}|${jowl}|${s}`, edge(s), 0.0125, 0.0125, 6, 60), trim, { outline: false, ...GT }));
        // Нащёчник: чеканная пластина с розеткой на шарнире
        if (cheek) for (const s of [-1, 1]) {
          const a = s * 1.12;
          const R = Rh(0.03) + 0.006;
          A(part(lathe('helmhinge', [[0, 0.02], [0.02, 0.018], [0.034, 0.008], [0.046, 0.009], [0.052, 0]], 18), trim, { pos: [Math.sin(a) * R, 0.05, Math.cos(a) * R], rot: [Math.PI / 2, 0, -a], outline: false, ...GT }));
        }
        crest(cls, g, out, r, steel, trim, cloth, 0.54, rank === 2 ? 1 : 0.8);
        return;
      }
      // Корона королей: золочёный венец с зубцами поверх лёгкого шлема; реликвия — чёрный венец-клинки с жаром внутри
      const relic = rank >= 4;
      const cap = relic ? 0x241a1e : cloth;
      A(part(G.halfSphere(0.425), cap, { pos: [0, 0.14, -0.01], scale: [1, 0.92, 1.06], outline: false, map: relic ? metalTex() : clothTex(), metal: relic ? 0.8 : 0, rough: relic ? 0.3 : 0.8 }));
      for (let i = 0; i < 2; i++) A(part(tube('crownarch', [[0, 0.24, 0.45], [0, 0.44, 0.34], [0, 0.56, 0.0], [0, 0.44, -0.34], [0, 0.24, -0.46]], 0.024, 0.024, 6, 24), trim, { rot: [0, Math.PI / 4 + (i * Math.PI) / 2, 0], outline: false, ...GT }));
      A(part(lathe('crownband', [[0.442, 0.16], [0.462, 0.165], [0.468, 0.21], [0.462, 0.262], [0.445, 0.268]], 30), relic ? 0x3a2226 : trim, { scale: [1, 1, 1.04], outline: false, side: THREE.DoubleSide, ...GT }));
      for (const y of [0.168, 0.26]) A(part(G.torus(0.464, 0.013, Math.PI * 2, 5, 36), relic ? 0xff6a3a : shade(trim, 0.85), { pos: [0, y, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1.04, 1], outline: false, ...GT }));
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const big = i % 2 === 0;
        const front = Math.max(0, Math.cos(a));
        const h = (big ? 0.2 : 0.12) * (1 + front * (i === 0 ? (relic ? 0.4 : 0.7) : 0.25));
        const p = relic
          ? plate(`crownblade${big}${h.toFixed(3)}`, [[-0.045, 0], [0.045, 0], [0.03, h * 0.5], [0.0, h * 1.5], [-0.022, h * 0.55]], 0.024, 0.009)
          : plate(`crownpoint${big}${h.toFixed(3)}`, [[-0.07, 0], [0.07, 0], [0.05, h * 0.45], [0.075, h * 0.62], [0.03, h * 0.7], [0, h], [-0.03, h * 0.7], [-0.075, h * 0.62], [-0.05, h * 0.45]], 0.022, 0.007);
        const m = part(p, relic ? 0x33181c : trim, { pos: [Math.sin(a) * 0.462, 0.255, Math.cos(a) * 0.48], rot: [0, a, 0], outline: false, ...GT });
        m.rotateX(0.14);
        A(m);
        if (big) A(part(G.sphere(0.024, 8, 6), i === 0 ? rar : relic ? 0xff7a3a : 0xf4f0ff, { pos: [Math.sin(a) * (0.47 + h * 0.16), 0.26 + h * (relic ? 0.4 : 1.02), Math.cos(a) * (0.488 + h * 0.16)], outline: false, metal: 0.3, rough: 0.15 }));
        if (!big && fine()) A(part(G.ico(0.022, 0), relic ? 0xffb03a : [0x3a8aff, 0x3ac86a, 0xe03a5a][i % 3], { pos: [Math.sin(a) * 0.472, 0.214, Math.cos(a) * 0.49], outline: false, rough: 0.12, metal: 0.2 }));
      }
      A(gem(relic ? 0xff3a1a : 0xff3a5a, 0.055, [0, 0.225, 0.488], out));
      crest(cls, g, out, r, relic ? 0x33181c : steel, trim, cloth, 0.55, 0.9);
      return;
    }

    case 'greathelm': {
      // Топфхельм: глухой шлем-ведро с крестовиной и смотровой щелью. Каждая редкость — своя выделка
      const sc = 1.05;
      const body = rank === 0 ? 0x7d7468 : steel;
      const BM: Mat = rank === 0 ? { metal: 0.65, rough: 0.6, map: metalTex() } : M;
      const slitY = 0.05;
      const prof: [number, number][] = rank >= 3
        ? [[0.4, -0.46], [0.44, -0.3], [0.468, -0.05], [0.468, 0.18], [0.41, 0.36], [0.26, 0.49], [0.1, 0.55], [0, 0.565]]
        : [[0.425, -0.47], [0.445, -0.3], [0.468, -0.02], [0.465, 0.2], [0.44, 0.36], [0.36, 0.45], [0.2, 0.485], [0, 0.49]];
      const slit = (x: number, y: number, z: number) => Math.atan2(Math.abs(x), z) < 1.13 && Math.abs(y - slitY) < 0.028 && Math.abs(x) > 0.03;
      A(part(openDome(`great3${rank >= 3 ? 'k' : 'b'}`, prof, (x, y, z) => !slit(x, y, z), [slitY - 0.028, slitY + 0.028]), body, { scale: [0.98, 1, sc], outline: false, side: THREE.DoubleSide, ...BM }));
      // Темнота за щелью; у эпических и выше в ней горит взгляд
      A(part(lathe('greatdark', [[0.44, -0.04], [0.445, 0.14]], 18, -1.45, 2.9), 0x0b0a0d, { scale: [0.98, 1, sc], outline: false, rough: 1 }));
      if (rank >= 2) for (const s of [-1, 1]) {
        const e = new THREE.Mesh(G.sphere(0.03, 12, 8), toon(rank >= 4 ? 0xff4a1a : rar, { emissive: rank >= 4 ? 0xff3a10 : rar, emissiveIntensity: 1.1 }));
        // Сияние пульсирует масштабом группы: форма глаза остаётся своей
        const eg = new THREE.Group();
        const ea = cls === 'werewolf' ? 0.56 : 0.31;
        eg.position.set(Math.sin(ea) * 0.446 * s, slitY - 0.003, Math.cos(ea) * 0.468);
        eg.rotation.set(0, s * ea, s * 0.2);
        e.scale.set(1.45, 0.46, 0.3);
        eg.add(e);
        A(eg);
        out.glow.push(eg);
      }
      const F = (y: number) => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) return (prof[i - 1][0] + ((prof[i][0] - prof[i - 1][0]) * (y - prof[i - 1][1])) / (prof[i][1] - prof[i - 1][1])) * sc; return 0; };
      const vert: V3[] = [];
      for (let i = 0; i <= 12; i++) { const y = -0.45 + i * 0.072; vert.push([0, y, F(y) + 0.012]); }
      const crossC = rank === 0 ? 0x5a5248 : trim;
      const CM = rank === 0 ? BM : GT;
      A(part(tube(`greatv${rank >= 3}`, vert, 0.034, 0.03, 7, 26, 0.6), crossC, { outline: false, ...CM }));
      // Оправа смотровой щели: замкнутый валик по самому шлему, у переносицы шире
      const on = (a: number, y: number, o = 0): V3 => { const R = F(y) / sc + o; return [Math.sin(a) * R * 0.98, y, Math.cos(a) * R * sc]; };
      const loop: V3[] = [];
      const W = 1.2;
      for (let i = 0; i < 24; i++) { const a = -W + (i / 23) * W * 2; loop.push(on(a, slitY + 0.046 - 0.016 * Math.pow(Math.abs(a) / W, 3), 0.008)); }
      loop.push(on(W + 0.045, slitY, 0.008));
      for (let i = 0; i < 24; i++) { const a = W - (i / 23) * W * 2; loop.push(on(a, slitY - 0.046 + 0.016 * Math.pow(Math.abs(a) / W, 3), 0.008)); }
      loop.push(on(-W - 0.045, slitY, 0.008), loop[0]);
      A(part(tube(`greatslit2|${rank >= 3}`, loop, 0.017, 0.017, 7, 110), crossC, { outline: false, ...CM }));
      // Верхняя тарелка приклёпана к стенке внахлёст, сзади — вертикальный шов
      const by = rank >= 3 ? 0.2 : 0.23;
      const ringAt = (y: number, o: number, n = 41): V3[] => Array.from({ length: n }, (_, i) => on((i / (n - 1)) * Math.PI * 2, y, o));
      if (rank >= 2) {
        A(part(sheet(`greatfrieze|${rank >= 3}`, fine() ? 60 : 28, 2, (u, v) => on(u * Math.PI * 2, by + 0.035 - v * 0.07, 0.0055), [9, 0.7]), rank >= 4 ? 0x7a2418 : trim, { outline: false, map: engraveTex(), metal: 0.85, rough: 0.34 }));
        for (const d of [-0.037, 0.037]) A(part(tube(`greatfr|${rank >= 3}|${d}`, ringAt(by + d, 0.006), 0.0085, 0.0085, 6, 80), crossC, { outline: false, ...CM }));
      } else A(part(tube('greatlap', ringAt(by, 0.004), 0.0095, 0.0095, 6, 80), rank === 0 ? 0x6a6258 : shade(steel, 0.8), { outline: false, ...BM }));
      if (fine()) {
        const rv = rank === 0 ? 0x9a9084 : trim;
        const dots = new THREE.Group();
        if (rank < 2) for (let i = 0; i < 16; i++) dots.add(part(G.sphere(0.0125, 6, 5), rv, { pos: on(((i + 0.5) / 16) * Math.PI * 2, by - 0.032, 0.003), outline: false, ...GT }));
        for (let i = 0; i < 6; i++) dots.add(part(G.sphere(0.0125, 6, 5), rv, { pos: on(Math.PI + 0.055, 0.12 - i * 0.095, 0.003), outline: false, ...GT }));
        A(dots);
      }
      A(part(tube(`greatseam|${rank >= 3}`, Array.from({ length: 9 }, (_, i) => on(Math.PI, by - 0.04 - i * ((by + 0.4) / 8), 0.003)), 0.0075, 0.0075, 5, 20), rank === 0 ? 0x6a6258 : shade(steel, 0.72), { outline: false, ...BM }));
      // Дыхательные отверстия крестиками, заклёпки, нижний край
      if (fine()) for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
        const a = s * (0.32 + (i % 3) * 0.17);
        const y = -0.12 - Math.floor(i / 3) * 0.085;
        A(part(G.sphere(0.015, 6, 4), 0x0d0c10, { pos: [Math.sin(a) * F(y) * 0.955, y, Math.cos(a) * F(y) * 1.005], outline: false, rough: 1 }));
      }
      if (fine()) A(part(rivetRing(0.445, 14, 0.015), rank === 0 ? 0x9a9084 : trim, { pos: [0, -0.4, 0], scale: [0.98, 1, sc], outline: false, ...GT }));
      A(part(G.torus(0.428, 0.02, Math.PI * 2, 5, 28), crossC, { pos: [0, -0.46, 0], rot: [Math.PI / 2, 0, 0], scale: [0.98, sc, 1], outline: false, ...CM }));
      if (cls === 'werewolf') {
        // Для волчьей морды — выступающее забрало с прорезями
        const SN: [number, number][] = [[0.25, 0], [0.235, 0.12], [0.195, 0.27], [0.15, 0.38], [0.115, 0.43], [0.06, 0.455], [0, 0.46]];
        const sn = new THREE.Group();
        sn.position.set(0, -0.085, 0.35);
        sn.rotation.x = Math.PI / 2 + 0.05;
        sn.scale.set(0.96, 1, 1);
        sn.add(part(lathe('greatsnout2', SN, 28), body, { outline: false, ...BM }));
        const sr = (h: number) => { for (let i = 1; i < SN.length; i++) if (h <= SN[i][1]) return SN[i - 1][0] + ((SN[i][0] - SN[i - 1][0]) * (h - SN[i - 1][1])) / (SN[i][1] - SN[i - 1][1]); return 0; };
        for (const [h, t] of [[0.13, 0.014], [0.375, 0.016]] as const) sn.add(part(G.torus(+(sr(h) + 0.002).toFixed(3), t, Math.PI * 2, 7, 32), crossC, { pos: [0, h, 0], rot: [Math.PI / 2, 0, 0], outline: false, ...CM }));
        // Гребень по спинке морды и дыхательные прорези по бокам (−z группы — верх)
        sn.add(part(tube('greatsnridge', [0.12, 0.2, 0.28, 0.375].map((h) => [0, h, -sr(h) - 0.004] as V3), 0.018, 0.013, 6, 16), crossC, { outline: false, ...CM }));
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
          const h = 0.175 + i * 0.048;
          sn.add(part(tube(`greatsnvent${s}|${i}`, [-0.42, 0, 0.42].map((q) => { const a = s * (Math.PI / 2 + 0.25) + q * (1 - i * 0.12); return [Math.sin(a) * (sr(h) + 0.001), h, Math.cos(a) * -(sr(h) + 0.001)] as V3; }), 0.0085, 0.0085, 5, 10), 0x0d0c10, { outline: false, rough: 1 }));
        }
        A(sn);
      }
      if (cls === 'dwarf' && !HEADS.dwarf) for (const [x, len, rz] of [[-0.2, 0.34, -0.12], [-0.07, 0.44, -0.04], [0.07, 0.44, 0.04], [0.2, 0.34, 0.12]] as const) {
        // Борода косицами из-под шлема
        A(part(braid(len, 0.055, 7), 0xc85a2a, { pos: [x, -0.42, 0.36 - Math.abs(x) * 0.35], rot: [-0.2, 0, rz], outline: false, map: hairTex() }));
        A(part(G.torus(0.04, 0.014, Math.PI * 2, 5, 12), trim, { pos: [x + rz * len * 0.8, -0.42 - len * 0.82, 0.36 - Math.abs(x) * 0.35 + 0.16 * len], rot: [Math.PI / 2, 0, 0], outline: false, ...GT }));
      }
      if (rank === 0) {
        // Вмятины и заплата
        A(part(plate('greatpatch', [[-0.08, -0.07], [0.09, -0.08], [0.08, 0.08], [-0.09, 0.06]], 0.016, 0.005), 0x94897a, { pos: [0.33, 0.24, 0.3], rot: [-0.2, 0.85, 0.2], outline: false, ...BM }));
        return;
      }
      if (rank === 2) A(part(lathe('greatcape', [[0.446, -0.355], [0.468, -0.4], [0.485, -0.475]], 36), cloth, { scale: [0.98, 1, sc], outline: false, side: THREE.DoubleSide, map: clothTex() }));
if (rank >= 3 && cls !== 'dwarf' && cls !== 'archer') for (const s of [-1, 1]) {
        // Чеканные крылья по бокам: перья веером назад, прижаты к шлему, у корня — розетка
        const w = new THREE.Group();
        const wc = rank >= 4 ? 0x7a2a20 : trim;
        for (let row = 0; row < 2; row++) for (let i = 0; i < (row ? 4 : 5); i++) w.add(part(featherGeo(row ? 0.2 - i * 0.018 : 0.36 - i * 0.04, row ? 0.036 : 0.04, 0.16, 0), row ? shade(wc, 1.12) : wc, { pos: [s * (0.004 + row * 0.014 + i * 0.002), -i * 0.022, 0], rot: [-0.72 - i * (row ? 0.3 : 0.25), s * Math.PI / 2, 0], outline: false, side: THREE.DoubleSide, metal: 0.9, rough: 0.3 }));
        w.add(part(lathe('greatros', [[0, 0.03], [0.018, 0.028], [0.026, 0.016], [0.044, 0.016], [0.052, 0]], 20), trim, { pos: [s * 0.02, -0.03, 0.01], rot: [0, 0, -s * Math.PI / 2], outline: false, ...GT }));
        w.position.set(s * 0.462, 0.13, 0.04);
        w.rotation.set(0, -s * 0.12, -s * 0.14);
        A(w);
      }
      crest(cls, g, out, r, steel, trim, cloth, rank >= 3 ? 0.56 : 0.49, 0.95);
      return;
    }

    case 'hornhelm': {
      // Варварский шлем: купол из клёпаных полос, меховая опушка и рога — от телячьих до драконьих
      const base = rank === 0 ? 0x7a4c2a : rank >= 4 ? 0x3a1a1c : steel;
      const BM: Mat = rank === 0 ? { map: lt, metal: 0, rough: 0.6 } : M;
      A(part(lathe('horndome', [[0.455, 0.14], [0.45, 0.22], [0.4, 0.36], [0.28, 0.48], [0.13, 0.54], [0, 0.555]], 24), base, { scale: [1, 1, 1.03], outline: false, ...BM }));
      // Полосы крест-накрест лежат на куполе по его профилю, на перекрестье — бляха
      const HP: [number, number][] = [[0.451, 0.19], [0.44, 0.255], [0.4, 0.36], [0.345, 0.427], [0.28, 0.48], [0.2, 0.521], [0.13, 0.541], [0.06, 0.553]];
      const hb = [...HP.map(([q, y]) => [0, y + 0.004, (q + 0.004) * 1.03] as V3), [0, 0.562, 0] as V3, ...HP.map(([q, y]) => [0, y + 0.004, -(q + 0.004) * 1.03] as V3).reverse()];
      for (let i = 0; i < 2; i++) A(part(tube('hornband2', hb, 0.031, 0.031, 8, 48, 0.42), rank === 0 ? 0x4a2e1a : trim, { rot: [0, (i * Math.PI) / 2, 0], scale: [1, 1, i ? 0.975 : 1], outline: false, ...(rank === 0 ? { map: lt } : GT) }));
      if (rank >= 1) A(part(lathe('hornboss', [[0, 0.03], [0.02, 0.027], [0.03, 0.014], [0.05, 0.012], [0.058, -0.004]], 22), trim, { pos: [0, 0.562, 0], outline: false, ...GT }));
      // Меховая опушка: пышный валик, шерсть растёт из него вниз и наружу в три ряда вразнобой
      const furC = [0x9a7a54, 0xb8a284, 0x8f879c, 0xefe6d6, 0x6a3c36][rank];
      A(part(G.torus(0.452, 0.052, Math.PI * 2, 8, 30), shade(furC, 0.95), { pos: [0, 0.195, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1.05, 1.15], outline: false, map: furTex() }));
      const n = fine() ? 30 : 15;
      const fur: LockSpec[][] = [[], []];
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < n; i++) {
          const a = ((i + row / 3 + (hash(i + row * 40) - 0.5) * 0.4) / n) * Math.PI * 2;
          // Под наносником шерсти нет
          if (rank >= 1 && Math.cos(a) > 0.99) continue;
          const [s, c] = [Math.sin(a), Math.cos(a) * 1.05];
          const f = c > 0.55 ? 0.62 : 1;
          const th = [1.2, 0.45, -0.25][row];
          const L = (0.11 + hash(i * 3 + row * 7) * 0.06) * f;
          const R = 0.452 + Math.cos(th) * 0.042;
          const y = 0.195 + Math.sin(th) * 0.05;
          const lean = (hash(i + row * 91) - 0.5) * 0.05;
          fur[(i + row) % 2].push({ pts: [[s * R, y, c * R], [s * (R + 0.032) + c * lean * 0.5, y - L * 0.25, c * (R + 0.032) - s * lean * 0.5], [s * (R + 0.034) + c * lean, y - L * 0.7, c * (R + 0.034) - s * lean], [s * (R + 0.012) + c * lean * 1.4, y - L * 1.1, c * (R + 0.012) - s * lean * 1.4]], facing: [s, 0.45, c], w: 0.062, thick: 0.55 });
        }
      for (const k of [0, 1]) A(part(lockBundle(`hornfur5|${n}|${k}|${rank >= 1}`, fur[k]), k ? furC : shade(furC, 1.18), { outline: false, map: furTex() }));
      const hornC = [0xd8c8a4, 0xe6dcc0, 0xb8a684, 0xfff0c8, 0x571a1c][rank];
      for (const s of [-1, 1]) {
        const H: V3[] = rank === 2
          ? [[s * 0.28, 0.3, 0.06], ...Array.from({ length: 11 }, (_, i) => { const q = i / 10; const an = -0.35 + q * 4.9; const rr = 0.24 - q * 0.13; return [s * (0.46 + q * 0.2), 0.22 + Math.cos(an) * rr, -0.06 - Math.sin(an) * rr] as V3; })] as V3[]
          : rank === 0 ? [[s * 0.36, 0.3, 0.04], [s * 0.5, 0.36, 0.06], [s * 0.56, 0.48, 0.1]]
          : rank === 1 ? [[s * 0.36, 0.28, 0.02], [s * 0.6, 0.3, 0.06], [s * 0.74, 0.46, 0.14], [s * 0.7, 0.66, 0.2]]
          : rank === 3 ? [[s * 0.36, 0.28, 0.02], [s * 0.66, 0.24, 0.1], [s * 0.86, 0.42, 0.2], [s * 0.82, 0.74, 0.22], [s * 0.64, 0.94, 0.12]]
          : [[s * 0.34, 0.3, 0.08], [s * 0.56, 0.46, 0.08], [s * 0.66, 0.74, -0.04], [s * 0.54, 1.0, -0.28]];
        A(part(horn(`bighorn3|${rank}|${s}`, H, rank === 0 ? 0.06 : 0.098, 0.006, { rings: rank === 0 ? 8 : 17, ridge: 0.13, base: shade(hornC, rank >= 4 ? 0.5 : 0.42), tip: rank >= 4 ? 0xb03a20 : shade(hornC, 1.05), seg: 52, round: 16 }), 0xffffff, { vertexColors: true, outline: false, rough: 0.42 }));
        const c = new THREE.CatmullRomCurve3(H.map((v) => new THREE.Vector3(...v)));
        // Кольца-оковы и насечки на роге
        for (let i = 0; i < 2; i++) {
          const t = (rank === 2 ? 0.15 : 0.1) + i * (rank === 0 ? 0.62 : 0.55);
          const m = part(G.torus((rank === 0 ? 0.06 : 0.095) * (1 - t * 0.85) + 0.004, i === 0 ? 0.02 : 0.012, Math.PI * 2, 7, 20), rank === 0 ? 0x5a5248 : trim, { outline: false, ...GT });
          m.position.copy(c.getPointAt(t));
          m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), c.getTangentAt(t));
          A(m);
        }
        if (rank >= 4) {
          A(part(tube(`bighorn2${s}`, [[s * 0.4, 0.22, 0.0], [s * 0.58, 0.18, 0.1], [s * 0.66, 0.06, 0.26]], 0.06, 0.008, 8, 14), hornC, { outline: false, rough: 0.5 }));
          const tip = new THREE.Mesh(G.sphere(0.024, 8, 6), toon(0xff5a1a, { emissive: 0xff4010, emissiveIntensity: 0.9 }));
          tip.position.set(s * 0.54, 1.0, -0.28);
          A(tip);
          out.glow.push(tip);
        }
      }
      if (rank >= 1) A(part(plate('hornnose2', [[-0.05, 0.12], [0, 0.17], [0.05, 0.12], [0.032, 0], [0.022, -0.085], [0, -0.12], [-0.022, -0.085], [-0.032, 0]], 0.028, 0.009), trim, { pos: [0, 0.155, 0.535], rot: [0.16, 0, 0], outline: false, ...GT }));
      if (rank >= 2) A(gem(rar, 0.036, [0, 0.262, 0.568], out));
      return;
    }

    case 'skullhelm': {
      // Череп зверя, надетый как капюшон: верхняя челюсть с клыками нависает надо лбом, лицо видно под ней
      const bone = [0xd9ceb4, 0xcfc6b0, 0xb9b0a4, 0xf4d27a, 0x3a1c20][rank];
      const BM: Mat = rank === 3 ? GT : { metal: rank >= 4 ? 0.5 : 0, rough: 0.55 };
      const sk = part(skullCap(), bone, { vertexColors: true, pos: [0, 0.01, 0], outline: false, map: undefined, ...BM });
      A(sk);
      // Мелочи ложатся на саму кость: высота — лучом сверху
      sk.updateMatrix();
      sk.matrixWorld.copy(sk.matrix);
      const ray = new THREE.Raycaster();
      const onSkull = (x: number, z: number, up = 0): V3 => {
        ray.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
        const h = ray.intersectObject(sk, false)[0];
        return [x, (h ? h.point.y : 0.3) + up, z];
      };
      const TH = rank >= 4 ? 0xe8b08a : rank === 3 ? 0xfff2cc : 0xf8f2e0;
      for (const s of [-1, 1]) {
        // Глазница: чёрная глубина, у старших в ней тлеет уголёк
        A(part(G.sphere(0.08, 12, 8), 0x0c090b, { pos: [s * 0.2, 0.355, 0.315], outline: false, rough: 1 }));
        if (rank >= 3) {
          const e = new THREE.Mesh(G.sphere(0.02, 8, 6), toon(rank >= 4 ? 0xff4a1a : rar, { emissive: rank >= 4 ? 0xff3a10 : rar, emissiveIntensity: 1.3 }));
          e.position.set(s * 0.212, 0.35, 0.392);
          A(e);
          out.glow.push(e);
        }
        // Клык и ряд зубов верхней челюсти
        A(part(tube(`skfang2${s}`, [[s * 0.092, 0.2, 0.545], [s * 0.1, 0.12, 0.57], [s * 0.088, 0.05, 0.555]], 0.027, 0.003, 8, 12), TH, { outline: false, rough: 0.35 }));
        for (let i = 0; i < (fine() ? 5 : 3); i++) A(part(G.cone(0.02 - i * 0.001, 0.07 - i * 0.006, 6), TH, { pos: [s * (0.128 + i * 0.026), 0.145, 0.5 - i * 0.052], rot: [Math.PI, 0, 0], outline: false }));
        for (let i = 0; i < 2; i++) A(part(G.cone(0.014, 0.05, 6), TH, { pos: [s * (0.02 + i * 0.034), 0.155, 0.6 - i * 0.014], rot: [Math.PI, 0, 0], outline: false }));
      }
      // Шкура, спадающая на затылок и плечи: сплошная подкладка, поверх неё пряди
      const peltC = [0x6a5a4a, 0x5a5e66, 0x3c3546, 0xe9dcc2, 0x2c1518][rank];
      A(part(lathe('skpeltin2', [[0.3, 0.24], [0.39, 0.2], [0.42, 0.13], [0.44, 0.0], [0.45, -0.2], [0.46, -0.32]], 24, Math.PI * 0.44, Math.PI * 1.12), shade(peltC, 0.6), { pos: [0, 0, -0.045], scale: [1, 1, 1.05], outline: false, map: furTex(), side: THREE.DoubleSide }));
      const pelt: LockSpec[] = [];
      const cnt = fine() ? 15 : 9;
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < cnt; i++) {
          const a = Math.PI * (0.42 + (i / (cnt - 1)) * 1.16) + (row % 2) * 0.05;
          const [s, c] = [Math.sin(a), Math.cos(a)];
          const y0 = 0.3 - row * 0.22;
          pelt.push({ pts: [[s * 0.41, y0 - 0.06, c * 0.43 - 0.04], [s * 0.485, y0 - 0.15, c * 0.5 - 0.045], [s * (0.5 + row * 0.03), y0 - 0.32 - hash(i + row * 20) * 0.07, c * (0.5 + row * 0.03) - 0.05]], facing: [s, 0.2, c], w: 0.088, thick: 0.6 });
        }
      A(part(lockBundle(`skpelt2${cnt}`, pelt), peltC, { outline: false, map: furTex() }));
      if (rank >= 1) {
        // Роспись и рога по редкости
        if (rank <= 2) for (const s of [-1, 1]) A(part(tube(`skpaint3${s}`, [0.0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4].map((z) => onSkull(s * 0.075, z, 0.006)), 0.016, 0.009, 6, 30, 1), rank === 1 ? 0x3a6ab0 : 0x9a4ad8, { outline: false }));
        for (const s of [-1, 1]) {
          const p: V3[] = rank === 1 ? [[s * 0.24, 0.48, -0.04], [s * 0.34, 0.62, -0.08], [s * 0.36, 0.76, -0.02]]
            : rank === 2 ? [[s * 0.24, 0.48, -0.06], [s * 0.42, 0.62, -0.18], [s * 0.56, 0.62, -0.36], [s * 0.62, 0.48, -0.46]]
            : rank === 3 ? [[s * 0.24, 0.48, -0.06], [s * 0.36, 0.7, -0.12], [s * 0.38, 0.92, -0.3], [s * 0.3, 1.02, -0.5]]
            : [[s * 0.24, 0.48, -0.04], [s * 0.46, 0.66, 0.0], [s * 0.52, 0.9, 0.12], [s * 0.4, 1.06, 0.26]];
          const [hb, ht] = rank >= 4 ? [0x14080a, 0x8a2a1a] : rank === 3 ? [0xb08830, 0xffe9a0] : [0x3a3028, 0xcfc2a6];
          A(part(horn(`skhorn2|${rank}|${s}`, p, 0.074, 0.006, { rings: 13, ridge: 0.16, base: hb, tip: ht, seg: 40, round: 14 }), 0xffffff, { vertexColors: true, outline: false, rough: 0.45, metal: rank === 3 ? 0.8 : 0 }));
          const [bx, by, bz] = p[0];
          A(part(furRing('skhornfur', 0.07, fine() ? 12 : 7, 0.07, 0.04, { flare: 0.8, seed: 5 }), peltC, { pos: [bx * 1.06, by + 0.05, bz], rot: [0, 0, -s * 0.5], outline: false, map: furTex() }));
        }
      }
      return;
    }

    case 'circlet': {
      // Венец: лицо и причёска открыты
      const metal = [0xb8733a, 0xd8dee4, 0xc8b0f0, 0xffcf4a, 0x4a1a20][rank];
      const y0 = 0.235;
      const ring = (dy: number, rad: number, th: number, c: number) => A(part(G.torus(rad, th, Math.PI * 2, 6, 40), c, { pos: [0, y0 + dy, 0.0], rot: [Math.PI / 2 - 0.1, 0, 0], scale: [0.905, 1.06, 1], outline: false, ...GT }));
      if (rank === 0) {
        // Медный обруч, витой из двух прутьев
        for (const k of [0, 1]) {
          const p: V3[] = Array.from({ length: 41 }, (_, i) => { const a = (i / 40) * Math.PI * 2; const w = a * 9 + k * Math.PI; return [Math.sin(a) * (0.39 + Math.cos(w) * 0.014), y0 + Math.sin(w) * 0.016 - Math.cos(a) * -0.04, Math.cos(a) * (0.455 + Math.cos(w) * 0.014)] as V3; });
          A(part(tube(`circtw${k}`, p, 0.013, 0.013, 5, 120), k ? 0x9a5a2a : metal, { outline: false, ...GT }));
        }
        A(part(G.sphere(0.032, 10, 8), 0x3a8a7a, { pos: [0, y0 + 0.045, 0.468], scale: [1, 1.2, 0.6], outline: false, rough: 0.2 }));
        return;
      }
      ring(0, 0.436, 0.02, metal);
      ring(0.034, 0.434, 0.009, shade(metal, 0.8));
      const stone = [0, 0x5ac8ff, 0xc060ff, 0xff3a5a, 0xff3a1a][rank];
      // Лобовая пластина: своя у каждой редкости
      const FP: V3 = [0, y0 + 0.045, 0.468];
      if (rank === 1) {
        // Тиара-полумесяц
        A(part(plate('circmoon', [[-0.14, 0.05], [-0.09, -0.01], [0, -0.035], [0.09, -0.01], [0.14, 0.05], [0.08, 0.03], [0, 0.012], [-0.08, 0.03]], 0.02, 0.006), metal, { pos: [0, FP[1] + 0.02, FP[2]], outline: false, ...GT }));
        A(gem(stone, 0.036, [0, FP[1] + 0.055, FP[2] + 0.01], out));
        for (const s of [-1, 1]) A(part(tube(`circfil${s}`, [[s * 0.05, FP[1], FP[2]], [s * 0.14, FP[1] + 0.07, FP[2] - 0.03], [s * 0.24, FP[1] + 0.03, FP[2] - 0.1], [s * 0.32, FP[1] - 0.02, FP[2] - 0.2]], 0.012, 0.006, 5, 16), metal, { outline: false, ...GT }));
      } else if (rank === 2) {
        // Крылатая диадема
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) A(part(plate(`circwing${i}`, [[0, 0], [0.05, 0.012], [0.15 - i * 0.02, 0.09 - i * 0.012], [0.09, 0.066], [0.02, 0.045]], 0.014, 0.005), i % 2 ? 0x9a70e0 : metal, { pos: [s * 0.35, y0 + 0.015 + i * 0.04, 0.24 - i * 0.02], rot: [0, s > 0 ? 1.0 : Math.PI - 1.0, 0.28 + i * 0.16], outline: false, ...GT }));
        A(part(plate('circdia', [[0, 0.13], [0.05, 0.04], [0.035, -0.05], [0, -0.1], [-0.035, -0.05], [-0.05, 0.04]], 0.022, 0.008), metal, { pos: [0, FP[1] + 0.02, FP[2] + 0.004], outline: false, ...GT }));
        A(gem(stone, 0.042, [0, FP[1] + 0.02, FP[2] + 0.02], out));
      } else if (rank === 3) {
        // Солнечный венец с лучами
        for (let i = 0; i < 9; i++) {
          const a = (i / 8 - 0.5) * 2.5;
          const h = 0.13 + 0.12 * Math.cos(a * 1.1);
          const m = part(plate(`circray${i}`, [[-0.022, 0], [0.022, 0], [0.008, h * 0.7], [0, h], [-0.008, h * 0.7]], 0.016, 0.005), metal, { pos: [Math.sin(a) * 0.392, y0 + 0.02, Math.cos(a) * 0.462], rot: [0, a, 0], outline: false, ...GT });
          m.rotateX(0.1);
          A(m);
          if (i % 2 === 0) A(part(G.sphere(0.017, 8, 6), 0xfff4d8, { pos: [Math.sin(a) * 0.4, y0 + 0.02, Math.cos(a) * 0.475], outline: false, rough: 0.15 }));
        }
        A(gem(stone, 0.05, [0, y0 + 0.03, 0.482], out));
      } else {
        // Терновый венец: чёрные шипы и парящие осколки
        for (let i = 0; i < (fine() ? 18 : 10); i++) {
          const a = (i / (fine() ? 18 : 10)) * Math.PI * 2;
          const h = 0.1 + hash(i) * 0.09 + Math.max(0, Math.cos(a)) * 0.08;
          const lean = (hash(i + 7) - 0.5) * 0.9;
          A(part(tube(`thorn${i}|${fine()}`, [[Math.sin(a) * 0.39, y0, Math.cos(a) * 0.46], [Math.sin(a + lean * 0.12) * 0.43, y0 + h * 0.6, Math.cos(a + lean * 0.12) * 0.5], [Math.sin(a + lean * 0.3) * 0.41, y0 + h * 1.25, Math.cos(a + lean * 0.3) * 0.48]], 0.02, 0.002, 5, 8), i % 3 ? metal : 0x7a1c20, { outline: false, metal: 0.7, rough: 0.35 }));
        }
        A(gem(stone, 0.052, [0, y0 + 0.03, 0.485], out));
        const orbit = new THREE.Group();
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const m = new THREE.Mesh(G.ico(0.03, 0), toon(0xff4a2a, { emissive: 0xff3010, emissiveIntensity: 0.8 }));
          m.position.set(Math.sin(a) * 0.36, 0.58 + (i % 2) * 0.05, Math.cos(a) * 0.36);
          m.scale.set(0.7, 1.7, 0.7);
          orbit.add(m);
        }
        A(orbit);
        out.spin.push(orbit);
      }
      return;
    }

    default: {
      // Капюшон
      const cl = clothTex();
      const spec: HoodSpec = { r: [0.455, 0.525, 0.5], w: 0.315, top: 0.335, bot: 0.44, peak: rank >= 2 ? 0.07 : 0.03, folds: 0.016, back: rank >= 1 ? 0.12 : 0.05 };
      const key = `shop${Math.min(2, rank)}`;
      A(part(hoodGeo(key, spec), cloth, { outline: false, map: cl, rough: 0.92, side: THREE.DoubleSide }));
      const edge = [0x5a4632, 0xd8c8a0, trim, trim, trim][rank];
      A(part(tube(`${key}rim`, hoodRim(spec), rank === 0 ? 0.022 : 0.026, rank === 0 ? 0.022 : 0.026, 7, 64), rank <= 1 ? shade(cloth, 0.75) : cloth, { outline: false, map: cl }));
      // Тесьма вдоль кромки и по гребню капюшона — лежит на самой ткани
      const hv = new THREE.Vector3();
      const at = (a: number, k: number, o = 1.008): V3 => { hoodPoint(spec, a, k, hv); return [hv.x * o, hv.y * o, hv.z * o]; };
      const EM: Mat = rank >= 2 ? GT : { rough: 0.7 };
      const BR: Mat = rank >= 2 ? { map: braidTex(), metal: 0.55, rough: 0.5 } : { map: cl, rough: 0.85 };
      const run = (nm: string, f: (t: number) => V3, w: number, n = 65) => A(part(tube(`${key}|${nm}`, Array.from({ length: n }, (_, i) => f(i / (n - 1))), w, w, 5, n * 2), edge, { outline: false, ...EM }));
      if (rank >= 1) {
        const [k0, k1] = rank >= 2 ? [0.055, 0.15] : [0.07, 0.115];
        A(part(sheet(`${key}|band`, fine() ? 72 : 36, 2, (u, v) => at((u - 0.5) * Math.PI * 2, k0 + (k1 - k0) * v), [rank >= 2 ? 26 : 8, 1]), edge, { outline: false, side: THREE.DoubleSide, ...BR }));
        for (const k of [k0, k1]) run(`e${k}`, (t) => at((t - 0.5) * Math.PI * 2, k, 1.01), 0.0075);
      }
      if (rank >= 2) {
        // Гребневой шов с тесьмой: ото лба к затылку
        const wd = 0.075;
        A(part(sheet(`${key}|ridge`, 2, 22, (u, v) => { const k = 0.15 + 0.74 * v; return at((u - 0.5) * 2 * wd * (1 - v * 0.2), k, 1.009); }, [1, 11]), edge, { outline: false, side: THREE.DoubleSide, map: braidTex(), metal: 0.55, rough: 0.5 }));
        for (const s of [-1, 1]) run(`rd${s}`, (t) => at(s * wd * (1 - t * 0.2), 0.15 + 0.74 * t, 1.011), 0.0055, 25);
      }
      // Пелерина обтекает плечи складками, у горла сходится под брошь, ниже расходится; у оборотня просторнее
      const wolf = cls === 'werewolf';
      const PR: [number, number][] = [[0.335, -0.32], [0.41, -0.365], [0.5, -0.43], [0.585, -0.52], [0.645, -0.63], [0.67, -0.76]];
      const drape = (u: number, v: number, o = 0): V3 => {
        const g = 0.09 + 0.46 * THREE.MathUtils.smoothstep(v, 0.22, 1);
        const a = g + (Math.PI * 2 - g * 2) * u;
        const q = Math.min(0.9999, v) * (PR.length - 1);
        const i = Math.floor(q);
        const t = q - i;
        const side = Math.sin(a) ** 2;
        const R = PR[i][0] + (PR[i + 1][0] - PR[i][0]) * t - (1 - side) * 0.05 * v + 0.016 * v * v * (Math.cos(a * 12) * 0.7 + Math.cos(a * 23 + 1) * 0.4) + o;
        const y = PR[i][1] + (PR[i + 1][1] - PR[i][1]) * t - 0.035 * v * v * Math.abs(Math.cos(a * 4.5)) - 0.05 * v * (1 - side) + o * 0.5;
        const k = wolf ? 1.12 : 1;
        return [Math.sin(a) * R * k, y + (wolf ? 0.045 : 0), Math.cos(a) * R * k - 0.06];
      };
      const ck = `hoodcape3|${wolf}`;
      A(part(sheet(ck, fine() ? 84 : 36, 12, (u, v) => drape(u, v), [5, 1.4]), cloth, { outline: false, map: rank >= 2 ? brocadeTex() : cl, rough: 0.9, side: THREE.DoubleSide }));
      const v0 = rank >= 2 ? 0.88 : 0.93;
      A(part(sheet(`${ck}|hem|${v0}`, fine() ? 84 : 36, 2, (u, v) => drape(u, v0 + (1.004 - v0) * v, 0.005), [rank >= 2 ? 34 : 6, 1]), rank === 0 ? shade(cloth, 0.7) : edge, { outline: false, side: THREE.DoubleSide, ...(rank === 0 ? { map: cl } : BR) }));
      for (const u of [0, 1]) A(part(tube(`${ck}|edge${u}`, Array.from({ length: 14 }, (_, i) => drape(u, i / 13, 0.003)), 0.01, 0.01, 6, 28), rank === 0 ? shade(cloth, 0.6) : edge, { outline: false, ...(rank === 0 ? {} : EM) }));
      // Брошь у горла
      const bz = (wolf ? 1.12 : 1) * 0.46 - 0.045;
      const by = -0.425 + (wolf ? 0.045 : 0);
      A(part(lathe('hoodclasp2', [[0, 0.03], [0.022, 0.028], [0.034, 0.014], [0.05, 0.015], [0.058, 0]], 20), rank === 0 ? 0x8a6a42 : trim, { pos: [0, by, bz], rot: [Math.PI / 2 - 0.5, 0, 0], outline: false, ...(rank === 0 ? { rough: 0.7 } : GT) }));
      if (rank >= 2) A(gem(rar, 0.026, [0, by + 0.016, bz + 0.026], out));
      if (rank === 0) {
        // Заплата на суровых нитках
        const v = new THREE.Vector3();
        hoodPoint(spec, 0.75, 0.32, v);
        const p = part(plate('hoodpatch2', [[-0.08, -0.07], [0.09, -0.08], [0.1, 0.06], [-0.07, 0.08]], 0.012, 0.003), 0x9a7a4e, { outline: false, map: cl });
        p.position.copy(v).multiplyScalar(1.012);
        p.lookAt(v.x * 3, v.y * 2.6, v.z * 3);
        A(p);
        return;
      }
      if (rank === 3) {
        // Венец мудрости: золотые листья лавра поверх капюшона
        for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
          const a = s * (0.16 + i * 0.27);
          const m = part(plate('laurel', [[0, 0], [0.032, 0.035], [0.026, 0.1], [0, 0.14], [-0.026, 0.1], [-0.032, 0.035]], 0.012, 0.004), trim, { pos: [Math.sin(a) * 0.45, 0.29, Math.cos(a) * 0.5 - 0.0], outline: false, ...GT });
          m.rotation.set(0.05, a, -s * (0.95 - (i % 2) * 0.35), 'YXZ');
          A(m);
        }
        A(gem(0x5ac8ff, 0.055, [0, 0.34, 0.49], out));
      }
      if (rank === 2 || rank === 4) {
        // Камень в оправе на кромке надо лбом
        const p = at(0, 0.1, 1.02);
        A(part(plate('hoodset', [[0, 0.07], [0.045, 0], [0, -0.07], [-0.045, 0]], 0.014, 0.005), trim, { pos: p, rot: [-0.75, 0, 0], outline: false, ...GT }));
        A(gem(rar, 0.036, [p[0], p[1] + 0.012, p[2] + 0.014], out));
      }
      if (cls && cls !== 'warrior' && cls !== 'mage') crest(cls, g, out, r, steel, trim, cloth, 0.55, 0.72);
      else if (cls === 'mage') crest(cls, g, out, r, cloth, trim, cloth, 0.56, 0.8);
      else {
        // Перья за брошью на виске: лежат по капюшону, кончики отходят назад
        const v = hoodPoint(spec, 1.15, 0.3, new THREE.Vector3()) ?? new THREE.Vector3();
        const w = new THREE.Group();
        for (const [i, c] of [rar, trim].entries()) {
          const f = part(featherGeo(0.4 - i * 0.1, 0.05, 0.12, 5), c, { rot: [-0.95 - i * 0.4, 0, 0], pos: [i * 0.012, 0, -0.01], outline: false, rough: 0.75, side: THREE.DoubleSide });
          w.add(f);
        }
        w.add(part(lathe('hoodbrooch', [[0, 0.016], [0.03, 0.014], [0.045, 0]], 12), trim, { pos: [0.01, 0, 0.01], rot: [0, 0, -Math.PI / 2], outline: false, ...GT }));
        w.position.copy(v).multiplyScalar(1.03);
        w.rotation.set(0, 0.0, -0.2);
        A(w);
      }
    }
  }
}
