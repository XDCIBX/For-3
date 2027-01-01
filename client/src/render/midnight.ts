import * as THREE from 'three';
import type { ZoneSnap } from '@game/shared';
import { own } from './bake';
import { DETAIL } from './detail';
import type { Effects } from './effects';
import { SHAPE, flow } from './flow';
import { easeOut, flatGeo, glowSprite, texMat, trailGeo, wallGeo } from './fxkit';
import { form, painted, type Daub } from './lookkit';
import type { V3 } from './sculpt';
import { clockTex } from './sigils';
import { softTex } from './textures';
import { G } from './toon';
import { M4, MUSTARD, R, SILVER, TAU, clamp01, knifeMat, many, pick, smooth, softBar, type FxZone, type Rate } from './umbrakit';

/**
 * «Полночь» (умение Полуночника). Из тени встаёт циферблат — двенадцать плит тёмного стекла. Минутная стрелка отбивает
 * часы: плита загорается, её клинок срывается на врага и остаётся стоять в земле, а луна над кругом прибывает на одну
 * двенадцатую. Клинки связаны нитями света — получается созвездие. После двенадцатого — полсекунды тишины, и полная луна
 * роняет клинок в середину часов: плиты разлетаются. Все сроки — из shared/src/sim/umbra.ts: удар каждые STEP с, полёт клинка FLY.
 */
const N = 12;
const STEP = 0.2;
const FLY = 0.16;
/** Длина клинка часа и лунного клинка; BLADE — доля лезвия от длины. */
const LEN = 2.3;
const GREAT = 5.4;
const BLADE = 0.78;
/** Где цифры (доля радиуса) и где встаёт луна. */
const RIM = 0.8;
const MOON = new THREE.Vector3(0, 4.5, -3.6);
const MOON_R = 1.35;
/** Куда смотрит камера: к ней разворачиваем плоские вещи. */
const VIEW = new THREE.Vector3(0, 0.74, 0.67).normalize();

const P0 = new THREE.Vector3(), P1 = new THREE.Vector3(), DIR = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
/** Вещь вдоль +z: поставить в точку p, направить по dir, плоской стороной к камере. */
const aim = (m: THREE.Matrix4, p: THREE.Vector3, dir: THREE.Vector3, sx: number, sy: number, sz: number) => {
  Y.copy(VIEW).addScaledVector(dir, -VIEW.dot(dir)).normalize();
  X.crossVectors(Y, dir);
  return m.makeBasis(X, Y, dir).scale(V3A.set(sx, sy, sz)).setPosition(p);
};
const V3A = new THREE.Vector3();

// ================================================================ формы

/** Плоская фигура по контуру (x, z), толщиной d. */
function slab(p: [number, number][], d: number): THREE.BufferGeometry {
  const s = new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, z)));
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2).rotateX(Math.PI / 2);
}
/** Контур, симметричный относительно оси: полуширины вдоль z. */
const mirrored = (rows: [number, number][]): [number, number][] => [...rows.map(([z, w]): [number, number] => [w, z]), ...rows.slice().reverse().filter(([, w]) => w > 0).map(([z, w]): [number, number] => [-w, z])];
/** Месяц рогами к +z: r — радиус, w — толщина в середине, half — полураствор. */
const crescent = (z0: number, r: number, w: number, half = 1.5): [number, number][] => {
  const a: [number, number][] = [], b: [number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const s = (i / 16) * 2 - 1, q = s * half, t = w * Math.pow(Math.max(0, 1 - s * s), 0.8) + 0.001;
    a.push([Math.sin(q) * r, z0 - Math.cos(q) * r]);
    b.push([Math.sin(q) * (r - t), z0 - Math.cos(q) * (r - t)]);
  }
  return [...a, ...b.reverse()];
};

/** Клинок часа остриём к +z, начало координат у гарды: узкий лист, гарда-месяц, обмотка, кольцо с лунным камнем. */
export const hourGeo = () =>
  form('mnBlade', () => {
    const rows: [number, number, number][] = [[0, 0.034, 0.02], [0.05, 0.05, 0.024], [0.24, 0.064, 0.024], [0.5, 0.055, 0.018], [0.67, 0.036, 0.012], [BLADE, 0, 0]];
    const leaf = (k: number, h: number, to: number) => {
      const pos: number[] = [];
      const quad = (a: V3, b: V3, c: V3, d: V3) => pos.push(...a, ...b, ...c, ...b, ...d, ...c);
      for (let i = 0; i < rows.length - 1; i++) {
        const [[z0, w0, h0], [z1, w1, h1]] = [rows[i], rows[i + 1]].map(([z, w, q]) => [z * to, w * k, q * h]);
        for (const s of [1, -1]) for (const q of [1, -1]) {
          const p: V3[] = [[0, h0 * q, z0], [w0 * s, 0, z0], [0, h1 * q, z1], [w1 * s, 0, z1]];
          if (s * q > 0) quad(p[0], p[2], p[1], p[3]);
          else quad(p[0], p[1], p[2], p[3]);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    };
    const parts: Daub[] = [
      [leaf(1, 1, 1), 0xeaf0ff],
      // Дол — ночная полоса посередине
      [leaf(0.34, 1.35, 0.8), 0x3a4796],
      [slab(crescent(0.14, 0.17, 0.062, 1.55), 0.045), 0xb9c6f4],
      [slab(mirrored([[-0.03, 0], [-0.01, 0.045], [0.02, 0.05], [0.05, 0]]), 0.07), MUSTARD],
      [G.cyl(0.019, 0.023, 0.17, 8), 0x231d30, [0, 0, -0.115], [Math.PI / 2, 0, 0]],
      [G.torus(0.034, 0.011, TAU, 6, 14), 0xb9c6f4, [0, 0, -0.232], [Math.PI / 2, 0, 0]],
      [G.sphere(0.02, 8, 6), 0xffffff, [0, 0, -0.232]],
    ];
    for (let i = 0; i < 3; i++) parts.push([G.torus(0.024, 0.007, TAU, 5, 10), MUSTARD, [0, 0, -0.06 - i * 0.052]]);
    return painted(parts);
  });
/** Стрелки часов вдоль +z, длина 1: минутная — копьецо с просечкой, часовая — с месяцем на конце. */
const handGeo = (long: boolean) =>
  form(`mnHand${long ? 1 : 0}`, () => {
    const l: Daub[] = long
      ? [[slab(mirrored([[-0.24, 0], [-0.19, 0.03], [-0.12, 0.011], [-0.05, 0.045], [0, 0.06], [0.05, 0.045], [0.11, 0.013], [0.56, 0.011], [0.62, 0.036], [0.68, 0.014], [0.73, 0.04], [0.8, 0.044], [1, 0]]), 0.014), 0xdfe7ff]]
      : [
          [slab(mirrored([[-0.2, 0], [-0.14, 0.05], [-0.06, 0.03], [0, 0.085], [0.07, 0.05], [0.13, 0.026], [0.5, 0.022], [0.54, 0.06], [0.585, 0.02]]), 0.014), 0xdfe7ff],
          [G.torus(0.105, 0.02, TAU, 6, 24), 0xdfe7ff, [0, 0, 0.69], [Math.PI / 2, 0, 0]],
          // В кольце — месяц, за кольцом — листок-остриё
          [slab(crescent(0.69, 0.07, 0.04, 2.1), 0.016), MUSTARD],
          [slab(mirrored([[0.79, 0.02], [0.85, 0.055], [0.89, 0.05], [1.04, 0]]), 0.014), 0xdfe7ff],
        ];
    l.push([G.cyl(0.04, 0.05, 0.03, 12), MUSTARD, [0, 0.01, 0]]);
    return painted(l);
  });

// ================================================================ рисунки

const made = new Map<string, THREE.CanvasTexture>();
function drawn(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const id = `${key}|${w}`;
  let t = made.get(id);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.name = key;
  made.set(id, t);
  return t;
}
/** Циферблат: ночное стекло со звёздной пылью, поверх — серебряные цифры и деления. */
const dialTex = () => {
  const S = DETAIL.level === 1 ? 512 : 1024;
  return drawn('mnDial', S, S, (g) => {
    const h = S / 2;
    const gr = g.createRadialGradient(h, h, 0, h, h, h);
    for (const [k, c] of [[0, '#2b3478'], [0.3, '#171c48'], [0.66, '#0e1130'], [0.95, '#12163c'], [1, '#2a3270']] as const) gr.addColorStop(k, c);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(h, h, h * 0.995, 0, TAU);
    g.fill();
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 260; i++) {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * h * 0.94, q = (0.5 + rnd() * rnd() * 2.2) * (S / 1024);
      g.fillStyle = `rgba(190,205,255,${0.2 + rnd() * 0.6})`;
      g.beginPath();
      g.arc(h + Math.cos(a) * d, h + Math.sin(a) * d, q, 0, TAU);
      g.fill();
    }
    // Фаски между плитами: светлая и тёмная грань
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * TAU;
      for (const [o, c] of [[-0.004, 'rgba(160,178,255,.55)'], [0.004, 'rgba(0,0,8,.8)']] as const) {
        g.strokeStyle = c;
        g.lineWidth = S * 0.0035;
        g.beginPath();
        g.moveTo(h + Math.sin(a + o) * h * 0.2, h - Math.cos(a + o) * h * 0.2);
        g.lineTo(h + Math.sin(a + o) * h * 0.99, h - Math.cos(a + o) * h * 0.99);
        g.stroke();
      }
    }
    const t = document.createElement('canvas');
    t.width = t.height = S;
    const q = t.getContext('2d')!;
    q.drawImage(clockTex().image as HTMLCanvasElement, 0, 0, S, S);
    q.globalCompositeOperation = 'source-in';
    q.fillStyle = '#d6dfff';
    q.fillRect(0, 0, S, S);
    g.drawImage(t, 0, 0);
  });
};
/** Двенадцать фаз луны, 4 × 3: от тонкого серпа до полной. */
const moonTex = () => {
  const C = DETAIL.level === 1 ? 96 : 192;
  return drawn('mnMoon', C * 4, C * 3, (g) => {
    const h = C / 2, r = h * 0.94;
    const full = document.createElement('canvas');
    full.width = full.height = C;
    const f = full.getContext('2d')!;
    const gr = f.createRadialGradient(h * 1.1, h * 0.9, 0, h, h, r);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.75, '#dbe4ff');
    gr.addColorStop(1, '#a8b8f0');
    f.fillStyle = gr;
    f.beginPath();
    f.arc(h, h, r, 0, TAU);
    f.fill();
    f.clip();
    for (const [x, y, q, a] of [[-0.35, -0.3, 0.3, 0.34], [-0.1, -0.48, 0.2, 0.26], [0.2, -0.22, 0.26, 0.3], [-0.42, 0.14, 0.22, 0.28], [0.08, 0.16, 0.16, 0.2], [0.36, 0.3, 0.2, 0.24], [-0.1, 0.52, 0.16, 0.3], [0.5, -0.1, 0.1, 0.2], [-0.62, -0.1, 0.09, 0.22], [0.2, 0.62, 0.08, 0.2]]) {
      const [cx, cy] = [h + x * r, h + y * r];
      const c = f.createRadialGradient(cx, cy, 0, cx, cy, q * r);
      c.addColorStop(0, `rgba(96,112,176,${a * 1.5})`);
      c.addColorStop(0.7, `rgba(96,112,176,${a})`);
      c.addColorStop(1, 'rgba(96,112,176,0)');
      f.fillStyle = c;
      f.fillRect(0, 0, C, C);
    }
    for (let i = 0; i < N; i++) {
      const k = 0.16 + 0.84 * (i / (N - 1));
      g.save();
      g.translate((i % 4) * C, ((i / 4) | 0) * C);
      // Тёмная сторона — пепельный свет: сквозь неё чуть видно землю
      const ash = g.createRadialGradient(h, h, r * 0.2, h, h, r);
      ash.addColorStop(0, 'rgba(30,37,96,.74)');
      ash.addColorStop(0.85, 'rgba(40,50,120,.8)');
      ash.addColorStop(1, 'rgba(130,150,235,.9)');
      g.fillStyle = ash;
      g.beginPath();
      g.arc(h, h, r, 0, TAU);
      g.fill();
      // Граница света мягкая: несколько проходов с чуть разной фазой
      for (let j = 0; j < 7; j++) {
        const q = Math.min(1, k + (j - 3) * 0.012), e = Math.cos(Math.PI * q) * r;
        g.save();
        g.globalAlpha = i === N - 1 ? 1 : 0.34;
        g.beginPath();
        g.arc(h, h, r, -Math.PI / 2, Math.PI / 2);
        g.ellipse(h, h, Math.abs(e), r, 0, Math.PI / 2, -Math.PI / 2, e > 0);
        g.clip();
        g.drawImage(full, 0, 0);
        g.restore();
      }
      g.restore();
    }
  });
};

/** Рисунки и формы «Полночи» — заранее, по одному за шаг (rehearse.ts). */
export function* nightForms(): Generator<void> {
  for (const make of [clockTex, dialTex, moonTex, hourGeo, () => handGeo(true), () => handGeo(false)]) {
    make();
    yield;
  }
}

// ================================================================ циферблат

/** Плиты: 12 секторов и середина одной сеткой, вершины считаем сами — так круг остаётся одной отрисовкой и разлетается на куски. */
class Plates {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private home: Float32Array;
  private pos: THREE.BufferAttribute;
  private col: THREE.BufferAttribute;
  /** Плита вершины и центры плит. */
  private of: Uint8Array;
  private mid: [number, number][] = [];
  private spin = Array.from({ length: N + 1 }, () => [(R() - 0.5) * 9, (R() - 0.5) * 9, 0.75 + R() * 0.6, 0.8 + R() * 0.5]);
  constructor() {
    const RR = [0.2, 0.46, 0.68, 0.84, 1], A = 5;
    const p: number[] = [], uv: number[] = [], idx: number[] = [], of: number[] = [];
    const add = (x: number, z: number, i: number) => {
      p.push(x, 0, z);
      uv.push(x * 0.5 + 0.5, 0.5 - z * 0.5);
      of.push(i);
    };
    for (let i = 0; i < N; i++) {
      const a0 = ((i + 1) / N) * TAU;
      const b = of.length;
      this.mid.push([Math.sin(a0) * 0.62, -Math.cos(a0) * 0.62]);
      RR.forEach((r, j) => {
        for (let q = 0; q <= A; q++) {
          const a = a0 + (q / A - 0.5) * (TAU / N);
          add(Math.sin(a) * r, -Math.cos(a) * r, i);
          if (j && q) {
            const v = b + j * (A + 1) + q;
            idx.push(v, v - 1, v - A - 1, v - 1, v - A - 2, v - A - 1);
          }
        }
      });
    }
    const b = of.length;
    add(0, 0, N);
    this.mid.push([0, 0]);
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * TAU;
      add(Math.sin(a) * 0.2, -Math.cos(a) * 0.2, N);
      if (i) idx.push(b, b + i, b + i + 1);
    }
    this.home = new Float32Array(p);
    this.of = new Uint8Array(of);
    const g = own(new THREE.BufferGeometry());
    this.pos = new THREE.BufferAttribute(new Float32Array(p), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(of.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', this.col);
    g.setIndex(idx);
    const m = texMat(dialTex(), 0xffffff, 1, false);
    m.vertexColors = true;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  /**
   * r — радиус; show(i) — проявление плиты 0..1; lit(i) — яркость; hop(i) — подскок; gap — щели между плитами;
   * fly — секунды с последнего удара (плиты разлетаются), life — общая непрозрачность.
   */
  update(r: number, show: (i: number) => number, lit: (i: number) => number, hop: (i: number) => number, gap: number, fly: number, life: number) {
    const H = this.home, O = this.pos.array as Float32Array, C = this.col.array as Float32Array;
    const at: number[][] = this.mid.map(([mx, mz], i) => {
      const s = show(i), l = lit(i), [wx, wz, v, u] = this.spin[i];
      const d = Math.hypot(mx, mz) || 1;
      const out = gap + (fly > 0 ? v * 1.35 * (1 - Math.exp(-fly * 3.4)) : 0);
      const y = 0.075 + hop(i) + (1 - s) * -0.1 + (fly > 0 ? u * 6.4 * fly - 7 * fly * fly : 0);
      const [sa, ca, sb, cb] = fly > 0 ? [Math.sin(wx * fly), Math.cos(wx * fly), Math.sin(wz * fly), Math.cos(wz * fly)] : [0, 1, 0, 1];
      return [mx, mz, (mx / d) * out, (mz / d) * out, Math.max(0.02, y), 0.55 + 0.45 * s, sa, ca, sb, cb, l, 0.9 * s * life];
    });
    for (let v = 0; v < this.of.length; v++) {
      const [mx, mz, ox, oz, y, k, sa, ca, sb, cb, l, a] = at[this.of[v]];
      // Поворот плиты вокруг своей середины: сначала по x, потом по z
      let lx = (H[v * 3] - mx) * k * r, lz = (H[v * 3 + 2] - mz) * k * r, ly = 0;
      [ly, lz] = [-lz * sa, lz * ca];
      [lx, ly] = [lx * cb - ly * sb, lx * sb + ly * cb];
      O[v * 3] = (mx + ox) * r + lx;
      O[v * 3 + 1] = y + ly;
      O[v * 3 + 2] = (mz + oz) * r + lz;
      C[v * 4] = l;
      C[v * 4 + 1] = l;
      C[v * 4 + 2] = l * 1.06;
      C[v * 4 + 3] = a;
    }
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }
}

interface Hit { t: number; p: THREE.Vector3; dir: THREE.Vector3 }
interface Dial { x: number; z: number; r: number; t: number; delay: number; hits: (Hit | null)[] }
/** Живые циферблаты: клинок, долетев, остаётся стоять в своём. */
const DIALS = new Set<Dial>();
/** Чей это клинок: круг с той же серединой, которому сейчас бить час n (две Тени могут ударить в одно место). */
const dialAt = (x: number, z: number, n: number) => {
  let best: Dial | null = null, miss = Infinity;
  for (const d of DIALS) {
    const m = Math.abs(d.t - d.delay - (n - 1) * STEP);
    if (Math.hypot(d.x - x, d.z - z) < 1 && m <= miss) [best, miss] = [d, m];
  }
  return best;
};
/** Клинок часа n ждёт над своей цифрой (относительно середины). */
const perch = (n: number, r: number, out: THREE.Vector3) => out.set(Math.sin((n / N) * TAU) * r * RIM, 2.35, -Math.cos((n / N) * TAU) * r * RIM);

export function clockZone(z0: ZoneSnap, o: THREE.Group, r: number, rate: Rate): FxZone {
  const D: Dial = { x: z0.x, z: z0.z, r, t: z0.t, delay: z0.delay, hits: Array.from({ length: N }, () => null) };
  DIALS.add(D);
  const ink = new THREE.Mesh(flatGeo, texMat(softTex(), 0x04051a, 0, false));
  ink.position.y = 0.045;
  ink.scale.setScalar(r * 1.75);
  ink.renderOrder = 1;
  // Свет под плитами: виден в щелях, когда часы вот-вот треснут
  const under = new THREE.Mesh(flatGeo, texMat(softTex(), 0xaebcff, 0, true));
  under.position.y = 0.055;
  under.renderOrder = 1;
  const plates = new Plates();
  const mist = flow(wallGeo, { shape: SHAPE.wall, pal: [0x04051a, 0x0d1136, 0x39438c], rep: [6, 0.5], flow: [0.05, -0.3], chan: [0.6, 0.4, 0, 0.1], turn: true, soft: 0.34, add: 0.2, a: 0.1, b: 0.2, erode: 0.4, op: 0 });
  o.add(ink, under, plates.mesh, mist);
  const steel = knifeMat();
  const hands = [false, true].map((long) => {
    const h = new THREE.Mesh(handGeo(long), steel);
    h.position.y = long ? 0.3 : 0.2;
    o.add(h);
    return h;
  });
  // Луна: фаза — клетка рисунка, своя сетка с четырьмя вершинами
  const face = own(new THREE.PlaneGeometry(2, 2));
  const fuv = face.attributes.uv as THREE.BufferAttribute;
  const moon = new THREE.Mesh(face, texMat(moonTex(), 0xffffff, 0, false));
  const halo = glowSprite(0x8ea4ff, 1, 0);
  const glow = glowSprite(0xdfe6ff, 1, 0);
  halo.renderOrder = 3;
  moon.renderOrder = 4;
  glow.renderOrder = 5;
  moon.lookAt(VIEW);
  o.add(halo, moon, glow);
  let phase = -1;
  const blades = many(hourGeo(), steel, N);
  const planted = many(hourGeo(), steel, N);
  const great = new THREE.Mesh(hourGeo(), steel);
  great.matrixAutoUpdate = false;
  great.visible = false;
  const silk = texMat(softBar(), 0xb8c6ff, 0, true);
  const lines = many(trailGeo, silk, N);
  lines.renderOrder = 6;
  const shine = texMat(softBar(), 0xd6e0ff, 0, true);
  const fall = new THREE.Mesh(trailGeo, shine);
  fall.matrixAutoUpdate = false;
  fall.frustumCulled = false;
  fall.renderOrder = 6;
  o.add(blades, planted, great, lines, fall);
  const gone = new THREE.Matrix4().makeScale(0.001, 0.001, 0.001).setPosition(0, -50, 0);
  // Минутная стрелка — на пружине: проскакивает деление и дрожит
  let hand = 0, hv = 0, ticks = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3();
  return {
    fade: 0.85,
    update(dt, t, z, fx, life) {
      D.t = t;
      const end = t - z.dur;
      const on = smooth(t / 0.4);
      // Сколько ударов уже было и затишье перед последним
      const beat = (t - z.delay) / STEP;
      const struck = Math.max(0, Math.min(N, Math.floor(beat + 1.001)));
      const hold = end > 0 ? 0 : smooth((t - z.delay - N * STEP - 0.02) / 0.3);
      const late = clamp01(1 - end / 0.85);
      const over = end > 0 ? late : 1;
      ink.material.opacity = (0.66 + hold * 0.2) * on * (end > 0 ? life : 1);
      under.scale.setScalar(r * (0.9 + hold * 0.25));
      under.material.opacity = (0.1 + hold * 0.75 + Math.sin(t * 50) * 0.08 * hold) * on * (end > 0 ? life * life : 1);
      mist.scale.set(r * 1.06, 0.9 + hold * 1.4, r * 1.06);
      mist.rotation.y -= dt * 0.25;
      mist.material.op = (0.3 + hold * 0.3) * on * (end > 0 ? Math.max(0, 1 - end * 4) : 1);
      plates.update(
        r,
        (i) => (i === N ? on : smooth((t - i * 0.022) / 0.24)),
        (i) => {
          if (i === N) return 0.7 + (struck / N) * 0.6 + hold * 1.2;
          const a = t - z.delay - i * STEP;
          return a < 0 ? 0.62 : 1.25 + 2.6 * Math.exp(-a * 7) + hold * 0.7;
        },
        (i) => {
          const a = t - z.delay - i * STEP;
          return (i < N && a > 0 ? 0.34 * Math.exp(-a * 9) * Math.sin(Math.min(Math.PI, a * 26)) : 0) + hold * (0.05 + 0.03 * Math.sin(t * 70 + i * 2));
        },
        hold * 0.03,
        Math.max(0, end),
        over,
      );
      // Стрелки
      if (struck !== ticks) {
        ticks = struck;
        hv += 9;
        const a = (struck / N) * TAU;
        for (let i = 0; i < 5; i++) fx.glow({ shape: 'star', x: o.position.x + Math.sin(a) * r * 0.74, y: 0.4, z: o.position.z - Math.cos(a) * r * 0.74, vx: (R() - 0.5) * 3, vy: 1.5 + R() * 2, vz: (R() - 0.5) * 3, life: 0.45, size: 0.22, color: pick([SILVER, 0xffffff]), gravity: 4, spin: 5 });
      }
      for (let left = Math.min(dt, 0.1); left > 0; left -= 0.016) {
        const d = Math.min(left, 0.016);
        hv += ((struck - hand) * 900 - hv * 26) * d;
        hand += hv * d;
      }
      const shake = hold * Math.sin(t * 90) * 0.02;
      hands[1].rotation.y = Math.PI - (hand / N) * TAU + shake;
      hands[0].rotation.y = Math.PI - (-0.25 + 0.25 * (struck / N)) * TAU - shake;
      hands.forEach((h, i) => {
        const k = on * (end > 0 ? Math.max(0, 1 - end * 7) : 1);
        h.scale.set(r * (i ? 0.86 : 0.8), r, r * (i ? 0.74 : 0.5)).multiplyScalar(Math.max(0.001, k));
      });
      // Луна восходит, прибывает с каждым ударом; полная — отдаёт свет клинку и гаснет
      const up = easeOut(clamp01(t / 0.55));
      const pulse = beat < 0 ? 0 : Math.exp(-Math.max(0, t - z.delay - (Math.max(1, struck) - 1) * STEP) * 9);
      const f = Math.max(0, struck - 1);
      if (f !== phase) {
        phase = f;
        const [u, v] = [(f % 4) / 4, 1 - (((f / 4) | 0) + 1) / 3];
        [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([a, b], i) => fuv.setXY(i, u + (0.004 + a * 0.992) / 4, v + (0.004 + b * 0.992) / 3));
        fuv.needsUpdate = true;
      }
      const full = struck / N;
      const spent = end > 0 ? 1 - Math.min(1, end * 2.2) : 1;
      moon.position.copy(MOON).add(A.set(0, (up - 1) * 3.2, 0));
      moon.scale.setScalar(MOON_R * (0.8 + 0.2 * up) * (1 + pulse * 0.07 + hold * 0.1 + Math.sin(t * 45) * 0.012 * hold) * (0.55 + 0.45 * spent));
      moon.material.opacity = up * spent;
      moon.material.color.setScalar(1 + pulse * 0.25 + hold * 0.12);
      halo.position.copy(moon.position);
      halo.scale.setScalar(MOON_R * (3.4 + full * 2.4 + hold * 1.6));
      halo.material.opacity = (0.16 + full * 0.28 + pulse * 0.12 + hold * 0.1) * up * spent;
      glow.position.copy(moon.position);
      glow.scale.setScalar(MOON_R * (2.4 + hold * 1.4));
      glow.material.opacity = (full * 0.1 + hold * 0.16) * up * spent;
      // Клинки часов: встают из плит рукоятью вперёд, ждут; перед своим ударом подаются вверх и назад
      for (let i = 0; i < N; i++) {
        const n = i + 1;
        const wait = beat - i;
        const born = easeOut(clamp01((t - 0.08 - i * 0.026) / 0.3));
        if (wait >= 0 || born <= 0) blades.setMatrixAt(i, gone);
        else {
          const near = smooth(1 + wait * 0.8);
          perch(n, r, A);
          A.y = A.y * born - LEN * 0.7 * (1 - born) + Math.sin(t * 2.6 + i * 1.7) * 0.08 + near * 0.65;
          // Покачиваются плоской стороной к камере
          T.set(Math.sin(t * 1.9 + i) * 0.07 - near * A.x * 0.03, -1, Math.cos(t * 1.7 + i * 2) * 0.05 - near * A.z * 0.03).normalize();
          blades.setMatrixAt(i, aim(M4, A, T, LEN * (1 + near * 0.15), LEN, LEN));
        }
        // Вонзившиеся: дрожат от удара, в затишье гудят, с последним ударом разлетаются
        const h = D.hits[i];
        if (!h) {
          planted.setMatrixAt(i, gone);
          lines.setMatrixAt(i, gone);
          continue;
        }
        const a = t - h.t;
        const ring = Math.sin(a * 75) * 0.11 * Math.exp(-a * 7) + Math.sin(t * 80 + i) * 0.025 * hold;
        A.copy(h.p);
        T.copy(h.dir);
        T.x += ring;
        let s = LEN;
        if (end > 0) {
          const d = Math.hypot(A.x, A.z) || 1;
          const g = Math.min(1, end / 0.45);
          A.x += (A.x / d) * end * 9;
          A.z += (A.z / d) * end * 9;
          A.y += end * 7 - end * end * 9;
          T.x += Math.sin(i * 2.1 + end * 11) * 1.6 * g;
          T.y += Math.cos(i * 1.3 + end * 9) * 1.6 * g;
          s *= Math.max(0.001, 1 - g * g);
        }
        planted.setMatrixAt(i, aim(M4, A, T.normalize(), s, s, s));
        // Нить созвездия — от рукояти прошлого клинка к этой; последняя замыкает круг
        const prev = D.hits[(i + N - 1) % N];
        if (!prev || end > 0.12 || (i === 0 && hold <= 0)) {
          lines.setMatrixAt(i, gone);
          continue;
        }
        A.copy(h.p).addScaledVector(h.dir, -LEN * 0.23);
        B.copy(prev.p).addScaledVector(prev.dir, -LEN * 0.23);
        T.subVectors(A, B);
        const len = T.length();
        if (len < 0.2) lines.setMatrixAt(i, gone);
        else {
          const fresh = i ? Math.exp(-a * 8) : 0;
          const go = i ? easeOut(clamp01(a / 0.12)) : hold;
          A.copy(B).addScaledVector(T, go);
          lines.setMatrixAt(i, aim(M4, A, T.divideScalar(len), 0.2 + fresh * 0.5 + hold * (0.12 + 0.07 * Math.sin(t * 60 + i)), 1, len * go));
        }
      }
      blades.instanceMatrix.needsUpdate = planted.instanceMatrix.needsUpdate = lines.instanceMatrix.needsUpdate = true;
      silk.opacity = 0.75 + hold * 0.25;
      // Лунный клинок: остриё проступает из полной луны, потом он срывается и к последнему удару уже в середине часов
      const drawT = end + 0.5;
      great.visible = fall.visible = drawT > 0;
      if (drawT > 0) {
        const out = easeOut(clamp01(drawT / 0.3));
        const k = clamp01((end + 0.2) / 0.2);
        P1.set(0, -0.9, 0);
        P0.copy(MOON);
        DIR.subVectors(P1, P0).normalize();
        const thin = end > 0 ? Math.max(0.001, 1 - Math.pow(clamp01(end / 0.8), 2)) : 1;
        // Растёт из середины луны остриём вниз, потом срывается: остриё — у луны → в земле
        const s = GREAT * (0.1 + 0.42 * out + 0.48 * k);
        A.copy(P0).addScaledVector(DIR, BLADE * s).lerp(P1, k * k);
        if (end > 0) DIR.x += Math.sin(end * 60) * 0.03 * Math.exp(-end * 7);
        DIR.normalize();
        B.copy(A).addScaledVector(DIR, -BLADE * s);
        great.matrix.copy(aim(M4, B, DIR, s * 1.05 * thin, s, s));
        great.matrixWorldNeedsUpdate = true;
        // Столб света вдоль клинка: вспыхивает в падении, схлопывается в нить и гаснет
        shine.opacity = end > 0 ? Math.pow(1 - clamp01(end / 0.8), 1.5) : 0.16 * out + 0.4 * k;
        fall.matrix.copy(aim(M4, A, DIR, end > 0 ? 2.8 * thin * thin + 0.3 : 1 + k * 1.3, 1, s * 1.5));
        fall.matrixWorldNeedsUpdate = true;
      }
      rate(dt, (16 + hold * 90) * (end > 0 ? 0 : 1), () => {
        const a = R() * TAU, d = Math.sqrt(R()) * r;
        const [x, zz] = [Math.sin(a) * d, -Math.cos(a) * d];
        if (hold > 0.2) {
          // Свет стекается к луне
          const q = 0.34;
          fx.glow({ shape: 'spark', x: o.position.x + x, y: 0.3, z: o.position.z + zz, vx: (MOON.x - x) / q, vy: (MOON.y - 0.3) / q, vz: (MOON.z - zz) / q, life: q, size: 0.16, color: pick([SILVER, 0xffffff]) });
        } else if (R() < 0.6) fx.glow({ shape: 'star', x: o.position.x + x, y: 0.15, z: o.position.z + zz, vy: 0.7 + R() * 0.9, life: 1, size: 0.15, color: pick([SILVER, 0xffffff, 0x8a9aff]), spin: 2 });
        else fx.puff({ shape: 'smoke', x: o.position.x + x, y: 0.15, z: o.position.z + zz, vy: 0.5, life: 1, size: 0.6, grow: 0.5, color: 0x10122a, alpha: 0.4, drag: 1 });
      });
    },
    dispose() {
      DIALS.delete(D);
      for (const m of [blades, planted, lines]) m.dispose();
      silk.dispose();
      shine.dispose();
    },
  };
}

// ================================================================ удары

/** Лента вдоль кривой: своя сетка, светится окно за клинком. */
function ribbon(at: (k: number, out: THREE.Vector3) => THREE.Vector3, w: number) {
  const K = 14;
  const pos = new Float32Array((K + 1) * 6), uv = new Float32Array((K + 1) * 4), col = new Float32Array((K + 1) * 8).fill(1);
  const idx: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i <= K; i++) {
    at(Math.max(0, i / K - 0.02), a);
    at(Math.min(1, i / K + 0.02), b);
    DIR.subVectors(b, a).normalize();
    X.crossVectors(VIEW, DIR).normalize().multiplyScalar(w / 2);
    at(i / K, a);
    pos.set([a.x - X.x, a.y - X.y, a.z - X.z, a.x + X.x, a.y + X.y, a.z + X.z], i * 6);
    uv.set([0, i / K, 1, i / K], i * 4);
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  const g = own(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const c = new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('color', c);
  g.setIndex(idx);
  const m = texMat(softBar(), 0xc4d2ff, 1, true);
  m.vertexColors = true;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  // Сетка своя у каждой ленты: разовый эффект кончился — отпустить (releaseFlow), иначе копится в видеопамяти
  mesh.userData.release = () => g.dispose();
  return {
    mesh,
    /** head — где клинок (0..1), fade — угасание всей ленты. */
    show(head: number, fade: number) {
      for (let i = 0; i <= K; i++) {
        const u = i / K;
        const v = u > head + 0.001 ? 0 : (0.25 + 0.75 * clamp01(1 - (head - u) * 1.3)) * (1 - fade) * smooth(u * 5) * clamp01(1 - (fade * 1.4 - u * 0.4));
        col[i * 8 + 3] = col[i * 8 + 7] = v;
      }
      c.needsUpdate = true;
    },
  };
}

export function midnightFx(E: Effects, e: { k: string; x: number; z: number; fx?: number; fz?: number; r?: number; rot?: number }): boolean {
  const { x, z } = e;
  const r = e.r ?? 3;
  switch (e.k) {
    case 'hourblade': {
      // Клинок срывается со своей цифры, описывает дугу и вонзается в цель
      const n = e.r ?? 12;
      const [cx, cz] = [e.fx ?? x, e.fz ?? z];
      const D = dialAt(cx, cz, n);
      const from = perch(n, D?.r ?? 5.5, new THREE.Vector3());
      from.x += cx;
      from.y += 0.65;
      from.z += cz;
      // Каждый чуть в стороне: двенадцать клинков в одном враге стоят веером
      const q = (n / N) * TAU;
      const to = new THREE.Vector3(x + Math.sin(q) * 0.28, 0, z - Math.cos(q) * 0.28);
      const top = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
      top.y += 2.3;
      top.x += Math.sin(q) * 0.9;
      top.z -= Math.cos(q) * 0.9;
      const at = (k: number, out: THREE.Vector3) => out.copy(from).multiplyScalar((1 - k) * (1 - k)).addScaledVector(top, 2 * k * (1 - k)).addScaledVector(to, k * k);
      const o = new THREE.Group();
      const k0 = new THREE.Mesh(hourGeo(), knifeMat());
      k0.matrixAutoUpdate = false;
      const tail = ribbon(at, 1.15);
      o.add(k0, tail.mesh);
      const dir = new THREE.Vector3(), p = new THREE.Vector3(), b = new THREE.Vector3();
      const fin = new THREE.Vector3().subVectors(to, top).normalize();
      // Не плашмя: вонзается круто
      fin.y = Math.min(fin.y, -0.85);
      fin.normalize();
      const rest = new THREE.Vector3().copy(to).addScaledVector(fin, 0.55 - BLADE * LEN);
      const stay = 0.34;
      E.add(o, FLY + stay, (k) => {
        const t = k * (FLY + stay);
        const f = Math.pow(Math.min(1, t / FLY), 1.5);
        const past = clamp01((t - FLY) / stay);
        tail.show(f, past);
        if (t < FLY) {
          at(f, p);
          at(Math.min(1, f + 0.05), b);
          dir.subVectors(b, p);
          if (dir.lengthSq() < 1e-6) dir.copy(fin);
          dir.normalize().lerp(fin, f * f * 0.6).normalize();
          // p — остриё
          k0.matrix.copy(aim(M4, p.addScaledVector(dir, -BLADE * LEN * 0.8), dir, LEN, LEN, LEN));
        } else if (D && DIALS.has(D)) k0.visible = false;
        else k0.matrix.copy(aim(M4, rest, fin, LEN * (1 - past) + 0.001, LEN, LEN));
        k0.matrixWorldNeedsUpdate = true;
      });
      E.star(from.x, from.y, from.z, 0xdfe6ff, 1.6, 0.14);
      E.later(FLY, () => {
        if (D) D.hits[(n - 1) % N] = { t: D.t, p: rest.clone().sub(P0.set(cx, 0, cz)), dir: fin.clone() };
        E.star(x, 0.9, z, 0xffffff, 2.6, 0.17);
        E.pillar(x, z, 0.3, 4.5, 'moon', 0.3, 0xffffff);
        E.cracks(x, z, 1.25, 0x9fb2ff, 0.7);
        E.light(x, 0.9, z, 0xaebcff, 9, 4.5, 0.2);
        E.fx.burst(x, 0.3, z, { n: 10, speed: 5, up: 4, life: 0.45, size: 0.17, colors: [0xffffff, SILVER, 0x8a9aff], gravity: 9, shape: 'spark' });
        for (let i = 0; i < 6; i++) {
          const a = R() * TAU, v = 2 + R() * 3;
          E.fx.puff({ shape: i % 2 ? 'shard' : 'smoke', x, y: 0.2, z, vx: Math.sin(a) * v, vy: 1.5 + R() * 2.5, vz: Math.cos(a) * v, life: 0.45 + R() * 0.25, size: i % 2 ? 0.26 : 0.5, color: pick([0x0c0e24, 0x1c2250, 0x2c3680]), alpha: 0.85, gravity: 6, drag: 1.5, spin: (R() - 0.5) * 12, rot: R() * 6 });
        }
        E.rattle(0.07, x, z);
      });
      return true;
    }
    case 'midnight':
      // Двенадцатый удар: лунный клинок пробил часы — вал ночи, за ним вал света, столп уходит к луне
      E.wall(x, z, r * 1.25, 2.6, 'ink', 0.6, { from: 0.15, op: 0.9 });
      E.wall(x, z, r * 1.5, 1.5, 'moon', 0.5, { from: 0.1, op: 0.85, delay: 0.04 });
      E.pillar(x, z, 1.1, 11, 'moon', 0.6, 0xffffff);
      E.cracks(x, z, r * 1.05, 0xaebcff, 1.5);
      E.star(x, 1.2, z, 0xffffff, 8, 0.32);
      E.flash(x, 1.4, z, 0xaebcff, 6, 0.3);
      E.light(x, 2.4, z, 0xc4d0ff, 46, 16, 0.55);
      // Осколки стекла и звёздная пыль
      for (let i = 0; i < 34; i++) {
        const a = R() * TAU, v = 5 + R() * 7;
        E.fx.puff({ shape: 'shard', x: x + Math.sin(a), y: 0.3, z: z + Math.cos(a), vx: Math.sin(a) * v, vy: 3 + R() * 7, vz: Math.cos(a) * v, life: 0.8 + R() * 0.5, size: 0.28 + R() * 0.25, color: pick([0x0e1130, 0x1c2250, 0x3a4796, 0xb9c6f4]), gravity: 11, drag: 1, spin: (R() - 0.5) * 16, rot: R() * 6 });
      }
      for (let i = 0; i < 16; i++) {
        const a = R() * TAU, v = 4 + R() * 4;
        E.fx.puff({ shape: 'smoke', x: x + Math.sin(a) * 1.5, y: 0.3, z: z + Math.cos(a) * 1.5, vx: Math.sin(a) * v, vy: 0.6 + R() * 1.6, vz: Math.cos(a) * v, life: 0.7 + R() * 0.5, size: 1, grow: 1, color: pick([0x0c0e22, 0x14173a, 0x1e2450]), alpha: 0.6, drag: 2.2, spin: (R() - 0.5) * 2, rot: R() * 6 });
      }
      E.fx.burst(x, 0.8, z, { n: 46, speed: 11, up: 6, life: 0.95, size: 0.24, colors: [0xffffff, SILVER, 0x8a9aff], gravity: 7, shape: 'star' });
      E.flashScreen(0.25);
      E.rattle(0.7, x, z);
      return true;
  }
  return false;
}
