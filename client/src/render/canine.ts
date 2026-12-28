import * as THREE from 'three';
import { part, toon } from './toon';
import { furTex } from './textures';
import { fine } from './details';
import { Sculpture, beastEye, boneWeights, both, fbm3, horn, noise3, sculpt, type BoneLine, type Clay, type V3 } from './sculpt';

/**
 * Волк одной лепкой: грудь, поджарый живот, загривок, косматый воротник и хвост — клочья шерсти вылеплены вместе с телом и
 * стекают по нему назад. Гнётся по костям без стыков: таз ходит относительно груди (галоп), у каждой лапы три сустава. Им же
 * сделан призрачный волк призывателя — у него своя раскраска и свечение.
 *
 * Начало координат — земля под серединой туловища, морда к +z. Поза сборки — стойка, поэтому в покое все повороты нулевые.
 */

export interface WolfCoat {
  /** Ключ лепки: у каждой раскраски своя. */
  key: string;
  back: number;
  side: number;
  belly: number;
  tip: number;
  /** Дух: лапы и кончики шерсти светятся и тают книзу. */
  ghost?: boolean;
  /** Во сколько раз крупнее шаг лепки: для стаи, что проносится мимо. */
  coarse?: number;
}

export interface WolfInput {
  moving: boolean;
  /** Скорость по земле, м/с. */
  v: number;
  windup: boolean;
  /** Секунд с последнего укуса. */
  atk: number;
}

const ss = THREE.MathUtils.smoothstep;
const smooth01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  foot: THREE.Group;
  front: boolean;
  side: number;
}

/** Суставы: плечо–локоть–запястье–лапа и бедро–колено–скакательный–лапа. */
const FORE: V3[] = [[0.135, 0.84, 0.4], [0.155, 0.55, 0.3], [0.16, 0.2, 0.36], [0.16, 0.045, 0.41]];
const HIND: V3[] = [[0.115, 0.84, -0.46], [0.155, 0.56, -0.32], [0.155, 0.29, -0.6], [0.155, 0.045, -0.545]];
const NECK: V3 = [0, 0.98, 0.44], HEAD: V3 = [0, 1.15, 0.76], LOIN: V3 = [0, 0.93, -0.08];
const TAIL: V3[] = [[0, 0.94, -0.63], [0, 0.8, -0.86], [0, 0.58, -1.03], [0, 0.4, -1.1]];

/** Клок шерсти: от корня на поверхности — назад и чуть наружу, острый конец приподнят. */
function tuft(root: V3, dir: V3, len: number, r: number): Clay {
  const l = Math.hypot(...dir) || 1;
  return { a: root, b: [root[0] + (dir[0] / l) * len, root[1] + (dir[1] / l) * len, root[2] + (dir[2] / l) * len], r, r2: 0.0085, k: 0.022 };
}

/** Гладкое тело без шерсти. */
function hull(): Clay[] {
  return both([
    { a: [0, 0.83, 0.26], s: [0.185, 0.27, 0.33] },
    { a: [0, 0.68, 0.36], s: [0.1, 0.14, 0.2], k: 0.08 },
    { a: [0, 0.87, -0.14], s: [0.135, 0.165, 0.34], k: 0.1 },
    { a: [0, 0.88, -0.44], s: [0.15, 0.17, 0.21], k: 0.08 },
    // Загривок и хребет
    { a: [0, 1.0, 0.36], b: [0, 0.99, -0.42], r: 0.1, r2: 0.07, k: 0.08 },
    // Шея
    { a: [0, 0.93, 0.42], b: [0, 1.12, 0.72], r: 0.185, r2: 0.13, k: 0.08 },
    { a: [0, 0.8, 0.5], b: [0, 1.04, 0.74], r: 0.12, r2: 0.09, k: 0.07 },
    // Передняя нога: лопатка, плечо, предплечье, пясть
    { a: [0.13, 0.9, 0.3], s: [0.075, 0.17, 0.12], rot: [0.35, 0, -0.1], k: 0.05 },
    { a: [0.135, 0.8, 0.38], b: [0.155, 0.58, 0.31], r: 0.095, r2: 0.062, k: 0.05 },
    { a: FORE[1], b: FORE[2], r: 0.056, r2: 0.036, k: 0.03 },
    { a: [0.158, 0.47, 0.295], s: [0.05, 0.1, 0.055], k: 0.03 },
    { a: FORE[2], b: FORE[3], r: 0.038, r2: 0.036, k: 0.02 },
    // Задняя: бедро, голень, плюсна
    { a: [0.12, 0.8, -0.44], s: [0.09, 0.19, 0.16], rot: [-0.35, 0, 0.05], k: 0.05 },
    { a: [0.13, 0.74, -0.4], b: HIND[1], r: 0.105, r2: 0.066, k: 0.05 },
    { a: HIND[1], b: [0.155, 0.33, -0.565], r: 0.064, r2: 0.034, k: 0.03 },
    { a: [0.155, 0.44, -0.46], s: [0.045, 0.1, 0.055], rot: [-0.8, 0, 0], k: 0.03 },
    { a: [0.155, 0.315, -0.61], b: [0.155, 0.07, -0.565], r: 0.034, r2: 0.033, k: 0.02 },
    // Лапы: подушка и четыре пальца
    ...[FORE[3], HIND[3]].flatMap((p): Clay[] => [
      { a: [p[0], 0.045, p[2] + 0.02], s: [0.05, 0.038, 0.058], k: 0.02 },
      ...[-1.5, -0.5, 0.5, 1.5].map((i): Clay => ({ a: [p[0] + i * 0.025, 0.036, p[2] + 0.076 - Math.abs(i) * 0.012], s: [0.0165, 0.026, 0.034], k: 0.01 })),
    ]),
    // Хвост: пушистое полено
    { a: TAIL[0], b: TAIL[1], r: 0.06, r2: 0.095, k: 0.05 },
    { a: TAIL[1], b: TAIL[2], r: 0.1, r2: 0.095, k: 0.05 },
    { a: TAIL[2], b: [0, 0.36, -1.12], r: 0.095, r2: 0.03, k: 0.05 },
  ]);
}

/** Кольца клочьев: точки по обхвату тела, каждая ложится на поверхность. */
function shag(h: Sculpture): Clay[] {
  const out: Clay[] = [];
  const rnd = (i: number, k = 0) => noise3(i * 1.7 + k * 9.1, k * 3.3, i * 0.37) * 0.5 + 0.5;
  // z середины кольца, y оси, клочьев, от угла до угла (0 — вверх), длина, толщина, насколько торчит, куда стекает по y
  const rings: [number, number, number, number, number, number, number, number, number][] = [
    [0.68, 1.08, 13, -Math.PI, Math.PI, 0.17, 0.038, 0.45, -0.25],
    [0.58, 1.02, 14, -Math.PI, Math.PI, 0.21, 0.05, 0.45, -0.3],
    [0.45, 0.96, 14, -Math.PI, Math.PI, 0.22, 0.054, 0.38, -0.35],
    [0.3, 0.9, 13, -2.4, 2.4, 0.21, 0.052, 0.28, -0.3],
    [0.13, 0.88, 11, -2.1, 2.1, 0.19, 0.048, 0.22, -0.3],
    [-0.05, 0.88, 10, -2.0, 2.0, 0.17, 0.044, 0.2, -0.3],
    [-0.23, 0.88, 9, -1.9, 1.9, 0.16, 0.042, 0.2, -0.35],
    [-0.41, 0.88, 9, -1.8, 1.8, 0.16, 0.042, 0.2, -0.45],
  ];
  rings.forEach(([z, y, n, a0, a1, len, r, flare, fall], j) => {
    for (let i = 0; i < n; i++) {
      const u = (i + (j % 2 ? 0.5 : 0) + (rnd(i, j) - 0.5) * 0.5) / (n - (a1 - a0 > 6 ? 0 : 1));
      const a = a0 + (a1 - a0) * u;
      const dx = Math.sin(a), dy = Math.cos(a);
      const R = h.hit(0, y, z, dx, dy, 0, 0.6) - r * 0.55;
      const k = 0.75 + rnd(i, j + 20) * 0.55;
      // Сбоку и сверху шерсть стекает назад, на груди и горле — свисает вниз
      const down = ss(-dy, -0.25, 0.5) * ss(z, 0.2, 0.55);
      const d: V3 = [dx * (flare + (0.22 - flare) * down), (dy * flare + fall * (1 - Math.max(0, dy) * 0.8)) * (1 - down) - down, -1 + down * 0.85];
      out.push(tuft([dx * R, y + dy * R, z], d, len * k, r * (0.8 + 0.4 * rnd(i, j + 40))));
    }
  });
  // Хвост: клочья ёлочкой к кончику
  for (let j = 0; j < 5; j++) {
    const t = j / 4, i0 = Math.min(1, Math.floor(t * 2)), f = t * 2 - i0;
    const A = TAIL[i0], B = TAIL[i0 + 1];
    const c: V3 = [0, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f];
    const d: V3 = [0, B[1] - A[1], B[2] - A[2]], L = Math.hypot(d[1], d[2]);
    for (let i = 0; i < 8; i++) {
      const a = (i + (j % 2) * 0.5) * (Math.PI / 4);
      const n: V3 = [Math.cos(a), (-d[2] / L) * Math.sin(a), (d[1] / L) * Math.sin(a)];
      out.push(tuft([c[0] + n[0] * 0.062, c[1] + n[1] * 0.062, c[2] + n[2] * 0.062], [n[0] * 0.4, (d[1] / L) + n[1] * 0.4, (d[2] / L) + n[2] * 0.4], 0.17 + 0.05 * rnd(i, j + 60), 0.038));
    }
  }
  // «Штаны» на бёдрах, очёсы за локтями, грудь
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      out.push(tuft([s * (0.14 + 0.03 * Math.sin(t * 3)), 0.84 - t * 0.3, -0.56 + t * 0.06], [s * 0.18, -0.75, -0.55], 0.13 + 0.04 * rnd(i, 70), 0.036));
      if (i < 4) out.push(tuft([s * 0.165, 0.7 - i * 0.055, 0.24 - i * 0.012], [s * 0.12, -0.8, -0.5], 0.1, 0.03));
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = ((i % 3) - 1) * 0.07, t = Math.floor(i / 3) / 2;
    out.push(tuft([x, 0.86 - t * 0.2, 0.585 - t * 0.02 - Math.abs(x) * 0.3], [x * 1.2, -1, -0.12], 0.17, 0.04));
  }
  return out;
}

const HEADCLAY = (): Clay[] => {
  const list: Clay[] = both([
    { a: [0, 0.03, 0.02], s: [0.125, 0.115, 0.15] },
    // Лоб, переносица, морда
    { a: [0, 0.075, 0.09], s: [0.085, 0.055, 0.1], k: 0.04 },
    { a: [0, 0.02, 0.17], b: [0, -0.018, 0.4], r: 0.072, r2: 0.043, k: 0.05 },
    { a: [0, 0.012, 0.2], b: [0, 0.012, 0.42], r: 0.04, r2: 0.028, k: 0.03 },
    { a: [0.034, -0.035, 0.22], b: [0.026, -0.036, 0.4], r: 0.042, r2: 0.032, k: 0.03 },
    // Скулы и щёки
    { a: [0.085, -0.01, 0.1], s: [0.05, 0.055, 0.09], rot: [0, -0.3, 0], k: 0.04 },
    // Надбровья: взгляд исподлобья
    { a: [0.022, 0.092, 0.165], b: [0.092, 0.098, 0.1], r: 0.02, r2: 0.024, k: 0.02 },
    // Глазницы
    { a: [0.062, 0.058, 0.176], r: 0.031, k: 0.016, cut: true },
    { a: [0.05, 0.03, 0.185], b: [0.082, 0.045, 0.13], r: 0.013, r2: 0.016, k: 0.02 },
    // Веко нависает над глазом
    { a: [0.036, 0.083, 0.182], b: [0.088, 0.078, 0.14], r: 0.0125, r2: 0.013, k: 0.01 },
    { a: [0.044, 0.035, 0.184], b: [0.084, 0.041, 0.147], r: 0.008, r2: 0.009, k: 0.01 },
    // Нос
    { a: [0, 0.012, 0.432], s: [0.033, 0.025, 0.025], k: 0.012 },
    { a: [0.017, 0.007, 0.455], r: 0.0085, k: 0.006, cut: true },
    // Рот: щель от носа к щеке
    { a: [0.055, -0.066, 0.38], b: [0.075, -0.058, 0.16], r: 0.008, r2: 0.012, k: 0.01, cut: true },
    { a: [0, -0.074, 0.3], s: [0.034, 0.012, 0.12], k: 0.012, cut: true },
    // Уши: толстая раковина с впадиной
    { a: [0.075, 0.11, -0.02], b: [0.108, 0.27, -0.045], r: 0.05, r2: 0.008, k: 0.03 },
    { a: [0.088, 0.13, 0.022], b: [0.112, 0.235, -0.012], r: 0.03, r2: 0.008, k: 0.012, cut: true },
  ]);
  // Бакенбарды и загривок: клочья назад и вниз
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const a = 0.1 + i * 0.36;
    list.push(tuft([s * (0.1 + 0.018 * Math.sin(a * 1.4)), 0.095 - i * 0.032, 0.035 - 0.012 * i], [s * 0.42, -0.2 - i * 0.07, -1], 0.13 + (i % 2) * 0.035, 0.034));
  }
  for (let i = 0; i < 5; i++) list.push(tuft([(i - 2) * 0.04, 0.115 - Math.abs(i - 2) * 0.01, -0.03], [(i - 2) * 0.1, 0.28, -1], 0.13, 0.03));
  return list;
};
const JAWCLAY = (): Clay[] => both([
  { a: [0, -0.012, 0.0], b: [0, -0.008, 0.25], r: 0.034, r2: 0.021, k: 0.03 },
  { a: [0.052, 0.012, -0.02], b: [0.017, 0.002, 0.235], r: 0.025, r2: 0.017, k: 0.03 },
  { a: [0, 0.022, 0.14], s: [0.022, 0.018, 0.12], k: 0.012, cut: true },
  { a: [0, 0.007, 0.13], s: [0.019, 0.008, 0.09], k: 0.006, col: 0xb8484a },
  { a: [0, -0.04, -0.02], b: [0, -0.045, -0.1], r: 0.03, r2: 0.006, k: 0.03 },
]);

export class WolfBody {
  readonly group = new THREE.Group();
  readonly head = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  private body = new THREE.Group();
  private neck = new THREE.Group();
  private loin = new THREE.Group();
  private jaw = new THREE.Group();
  private tail: THREE.Group[] = [];
  private legs: Leg[] = [];
  private walk = Math.random() * 10;
  private t = Math.random() * 10;
  private mv = 0;
  private cr = 0;

  constructor(coat: WolfCoat) {
    const { ghost } = coat;
    const bone = (o: THREE.Group, parent: THREE.Object3D, at: V3, from: V3 = [0, 0, 0]) => {
      o.userData.anim = true;
      o.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
      parent.add(o);
      return o;
    };
    this.group.add(this.body);
    this.body.userData.anim = true;
    bone(this.neck, this.body, NECK);
    bone(this.head, this.neck, HEAD, NECK);
    bone(this.loin, this.body, LOIN);
    this.tail = [bone(new THREE.Group(), this.loin, TAIL[0], LOIN)];
    this.tail.push(bone(new THREE.Group(), this.tail[0], TAIL[1], TAIL[0]));
    const rig: { bone: THREE.Object3D; line: BoneLine }[] = [
      { bone: this.body, line: { p: [[0, 0.86, 0.04], [0, 0.84, 0.36]], r: 0.24 } },
      { bone: this.neck, line: { p: [[0, 1.0, 0.54], [0, 1.09, 0.68]], r: 0.18 } },
      { bone: this.head, line: { p: [[0, 1.12, 0.74], [0, 1.17, 0.95]], r: 0.15 } },
      { bone: this.loin, line: { p: [[0, 0.88, -0.2], [0, 0.88, -0.54]], r: 0.2 } },
      { bone: this.tail[0], line: { p: [[0, 0.93, -0.68], TAIL[1]], r: 0.09 } },
      { bone: this.tail[1], line: { p: [TAIL[1], TAIL[2], TAIL[3]], r: 0.1 } },
    ];
    for (const front of [true, false]) for (const s of [-1, 1]) {
      const J = (front ? FORE : HIND).map((p): V3 => [p[0] * s, p[1], p[2]]);
      const base = front ? this.body : this.loin;
      const hip = bone(new THREE.Group(), base, J[0], front ? [0, 0, 0] : LOIN);
      const knee = bone(new THREE.Group(), hip, J[1], J[0]);
      const foot = bone(new THREE.Group(), knee, J[2], J[1]);
      this.legs.push({ hip, knee, foot, front, side: s });
      rig.push(
        { bone: hip, line: { p: [[J[0][0], J[0][1] - 0.08, J[0][2]], J[1]], r: 0.085 } },
        { bone: knee, line: { p: [J[1], J[2]], r: 0.055 } },
        { bone: foot, line: { p: [J[2], J[3], [J[3][0], 0.03, J[3][2] + 0.09]], r: 0.045 } },
      );
    }
    const C = { back: new THREE.Color(coat.back), side: new THREE.Color(coat.side), belly: new THREE.Color(coat.belly), tip: new THREE.Color(coat.tip) };
    /** Шерсть: пряди светлее и темнее вдоль тела, у корней темно, на концах — светлый кончик. */
    const fur = (c: THREE.Color, x: number, y: number, z: number, n: THREE.Vector3, open: number, up: number, low: number) => {
      c.copy(C.side).lerp(C.back, up).lerp(C.belly, low);
      const streak = noise3(x * 26, y * 26, z * 7) * 0.5 + noise3(x * 55, y * 55, z * 13) * 0.3;
      c.multiplyScalar(1 + streak * 0.24 + n.y * 0.06);
      c.lerp(C.tip, Math.max(0, open - 0.72) * 1.6 * (0.35 + up * 0.5) * (ghost ? 1.3 : 0.7));
    };
    const O = { map: fine() ? furTex() : undefined, rough: ghost ? 0.55 : 0.92, outline: false as const, ...(ghost ? { emissive: 0x1f9fb4, emissiveIntensity: 0.42 } : {}) };
    const list = hull();
    const h = new Sculpture(list);
    if (fine()) list.push(...shag(h));
    const flesh = part(
      sculpt(`wolf|${coat.key}`, list, {
        cell: 0.0185 * (coat.coarse ?? 1), col: 0xffffff, uv: 2.6, ao: 0.7, reach: 0.06, floor: 0,
        bump: (x, y, z) => (noise3(x * 34, y * 34, z * 9) * 0.0035 + fbm3(x * 9, y * 9, z * 4) * 0.004) * ss(y, 0.08, 0.3),
        paint: (c, x, y, z, n, open) => {
          const w = fbm3(x * 6, y * 5, z * 4) * 0.12;
          const up = ss(y + w + n.y * 0.08, 0.86, 1.06) * (1 - ss(z, 0.72, 0.95) * 0.3);
          const chest = ss(z + w, 0.4, 0.62) * (1 - ss(y, 0.86, 1.0));
          const under = 1 - ss(y + w * 0.6 + Math.abs(x) * 0.35, 0.68, 0.8);
          const legIn = ss(Math.abs(x), 0.1, 0.17);
          fur(c, x, y, z, n, open, up, Math.max(chest, under * (1 - legIn * 0.55)) * 0.9);
          // Чулки и когти
          if (!ghost) c.multiplyScalar(1 - 0.35 * (1 - ss(y, 0.05, 0.16)));
          else c.lerp(C.tip, (1 - ss(y, 0.05, 0.5)) * 0.65);
        },
        weights: boneWeights(rig.map((r) => r.line), 7),
      }), 0xffffff, O);
    flesh.userData.bones = rig.map((r) => r.bone);
    this.body.add(flesh);

    // Голова: череп с мордой и отдельная челюсть
    const H = this.head;
    H.add(part(sculpt(`wolfHead|${coat.key}`, HEADCLAY, {
      cell: 0.0095 * (coat.coarse ?? 1), col: 0xffffff, uv: 4, ao: 0.75, reach: 0.03,
      bump: (x, y, z) => noise3(x * 60, y * 60, z * 18) * 0.0018 * (1 - ss(z, 0.2, 0.36) * 0.7),
      paint: (c, x, y, z, n, open) => {
        const ax = Math.abs(x);
        const mask = ss(y + z * 0.25, 0.06, 0.13) * (1 - ss(ax, 0.1, 0.16) * 0.4);
        const pale = Math.max(1 - ss(y - z * 0.05, -0.05, 0.0), ss(ax, 0.05, 0.09) * (1 - ss(y, 0.02, 0.07)) * 0.8);
        fur(c, x, y, z, n, open, mask, pale);
        if (!ghost) {
          // Тёмный нос, губы и обводка глаз; розоватое нутро уха
          const nose = 1 - ss(Math.hypot(x, y - 0.012, z - 0.44), 0.03, 0.042);
          c.lerp(INK, Math.max(nose, (1 - ss(Math.abs(y + 0.064), 0.004, 0.013)) * ss(z, 0.13, 0.18), 1 - ss(Math.hypot(ax - 0.062, y - 0.058, z - 0.172), 0.024, 0.04)) * 0.92);
          if (y > 0.13 && n.z > 0.2 && open < 0.75) c.lerp(EAR, 0.5);
        } else c.lerp(DEEP, (1 - ss(Math.hypot(ax - 0.062, y - 0.058, z - 0.172), 0.022, 0.04)) * 0.8);
      },
    }), 0xffffff, O));
    bone(this.jaw, H, [0, -0.082, 0.13]);
    this.jaw.add(part(sculpt(`wolfJaw|${coat.key}`, JAWCLAY, {
      cell: 0.0085 * (coat.coarse ?? 1), col: coat.belly, uv: 4, ao: 0.6, reach: 0.02,
      paint: (c, x, y, z) => {
        if (y > 0.016 && !ghost) c.lerp(INK, 0.75 * ss(Math.abs(x), 0.012, 0.022));
        c.multiplyScalar(1 + noise3(x * 50, y * 50, z * 16) * 0.12);
      },
    }), 0xffffff, O));
    const tooth = () => horn('wolfFang', [[0, 0.004, 0], [0.001, -0.02, 0.003], [0, -0.042, -0.004]], 0.0095, 0.0012, { base: 0xe8dcc0, tip: 0xfffaf0, seg: 5, round: 6 });
    const teeth: [number, number, number, number, boolean][] = [];
    for (const s of [-1, 1]) {
      teeth.push([s * 0.034, -0.052, 0.392, 1.15, false], [s * 0.028, 0.012, 0.236, 1, true]);
      if (fine()) for (let i = 0; i < 5; i++) teeth.push([s * (0.041 + i * 0.0045), -0.054, 0.34 - i * 0.034, 0.5 + (i > 2 ? 0.12 : 0), false], [s * (0.03 + i * 0.004), 0.012, 0.2 - i * 0.032, 0.45, true]);
      if (fine()) teeth.push([s * 0.011, -0.05, 0.418, 0.4, false], [s * 0.01, 0.012, 0.25, 0.38, true]);
    }
    const TO = { rough: 0.3, outline: false as const, ...(ghost ? { emissive: 0x9ff4ff, emissiveIntensity: 0.6 } : {}) };
    for (const [x, y, z, k, low] of teeth) (low ? this.jaw : H).add(part(tooth(), 0xffffff, { ...TO, pos: [x, y, z], rot: [low ? Math.PI : 0, 0, 0], scale: k }));
    // Глаза: у зверя янтарные, у духа — чистый свет
    for (const s of [-1, 1]) {
      if (ghost) {
        const e = new THREE.Mesh(EYE_G, EYE_M);
        e.position.set(s * 0.058, 0.057, 0.158);
        e.scale.set(1, 0.72, 0.8);
        H.add(e);
      } else H.add(part(beastEye(0.026, 0xffa818, 0xffe070, { slit: false, glow: 1.25, white: 0x4a3418, pupil: 0.42 }), 0xffffff, { rough: 0.12, outline: false, pos: [s * 0.056, 0.058, 0.155], rot: [0.05, s * 0.55, 0] }));
    }
    if (ghost && fine()) {
      // Руны на плечах и лбу — чистый свет
      const m = new THREE.Mesh(markGeo(boneWeights(rig.map((r) => r.line), 7)), EYE_M);
      m.userData.bones = rig.map((r) => r.bone);
      this.body.add(m);
    }
    this.mouth.position.set(0, -0.05, 0.46);
    H.add(this.mouth);
  }

  update(dt: number, s: WolfInput) {
    this.t += dt;
    const t = this.t;
    this.mv += ((s.moving ? 1 : 0) - this.mv) * Math.min(1, dt * 9);
    this.cr += ((s.windup ? 1 : 0) - this.cr) * Math.min(1, dt * 16);
    const mv = this.mv;
    const v = s.moving ? Math.max(1.5, s.v) : 3;
    const run = Math.min(1, Math.max(0, (v - 2) / 2.2));
    if (mv > 0.02) this.walk += dt * (5 + v * 1.15) * Math.min(1, mv * 1.4);
    const w = this.walk;
    // Бросок: присел и отпрянул → прыжок с раскрытой пастью → щёлкнул зубами, мотнул головой
    const a = s.atk;
    const lunge = a < 0.42 ? Math.sin(Math.min(1, a / 0.42) * Math.PI) : 0;
    const reach = a < 0.42 ? Math.sin(Math.min(1, a / 0.3) * Math.PI * 0.5) * (1 - smooth01((a - 0.22) / 0.2)) : 0;
    const shake = a > 0.12 && a < 0.5 ? Math.sin((a - 0.12) * 34) * (0.5 - a) * 1.2 : 0;
    const cr = this.cr * (1 - reach);
    for (const l of this.legs) {
      // Галоп: пары передних и задних с малым сдвигом; рысь — по диагонали
      const ga = w + (l.front ? 0 : Math.PI * 0.85) + (l.side > 0 ? 0.45 : 0);
      const tr = w + (l.front === l.side > 0 ? 0 : Math.PI);
      const sh = Math.sin(ga) * run + Math.sin(tr) * (1 - run);
      const fold = Math.max(0, Math.cos(ga)) * run + Math.max(0, Math.cos(tr)) * (1 - run);
      const amp = (0.4 + run * 0.36) * mv;
      const F = fold * (0.55 + run * 0.6) * mv;
      if (l.front) {
        l.hip.rotation.x = -sh * amp - reach * 0.95 + cr * 0.32;
        l.knee.rotation.x = -F * 0.75 - reach * 0.25 - cr * 0.85;
        l.foot.rotation.x = F * 1.7 + reach * 0.5 + cr * 0.55;
      } else {
        l.hip.rotation.x = -sh * amp - F * 0.15 + reach * 0.75 - cr * 0.45;
        l.knee.rotation.x = F * 0.75 + reach * 0.35 + cr * 0.75;
        l.foot.rotation.x = -F * 0.95 - reach * 0.15 - cr * 0.35;
      }
    }
    // Хребет: в галопе таз подбирается под грудь и распрямляется
    const flex = Math.sin(w + 0.5) * run * mv;
    this.loin.rotation.x = -flex * 0.24 - reach * 0.12 + cr * 0.1;
    this.loin.rotation.y = Math.sin(w) * 0.05 * (1 - run) * mv;
    const bob = Math.sin(w - 0.6);
    const breath = Math.sin(t * 2.4) * (1 - mv);
    this.body.position.y = (bob * 0.08 * run + Math.abs(Math.sin(w)) * 0.025 * (1 - run)) * mv - cr * 0.15 + lunge * 0.2 + breath * 0.004;
    this.body.position.z = reach * 0.55 - cr * 0.16;
    this.body.rotation.x = -Math.cos(w - 0.6) * 0.1 * run * mv + cr * 0.06 - reach * 0.2;
    this.body.rotation.z = Math.sin(t * 0.9) * 0.015 * (1 - mv);
    this.neck.rotation.x = 0.12 * mv + cr * 0.3 - reach * 0.18 + Math.cos(w - 0.9) * 0.1 * run * mv + Math.sin(t * 1.1) * 0.05 * (1 - mv);
    this.neck.rotation.y = (Math.sin(t * 0.7) * 0.22 + Math.sin(t * 0.31) * 0.15) * (1 - mv) * (1 - cr) + shake * 0.5;
    this.head.rotation.x = -0.05 * mv - cr * 0.22 + reach * 0.06 - Math.cos(w - 1.2) * 0.07 * run * mv;
    this.head.rotation.y = this.neck.rotation.y * 0.5 + shake;
    this.head.rotation.z = shake * 0.7 + Math.sin(t * 0.53) * 0.05 * (1 - mv);
    this.jaw.rotation.x = cr * 0.3 + Math.sin(t * 40) * 0.02 * cr + (a < 0.13 ? 0.8 * Math.min(1, a / 0.05) : a < 0.2 ? 0.05 : 0) + mv * (0.14 + Math.sin(w) * 0.05) + 0.03 + Math.max(0, breath) * 0.02;
    const wag = Math.sin(t * (mv > 0.5 ? 6 : 2.4));
    this.tail[0].rotation.x = 0.26 * mv + cr * 0.3 - reach * 0.4 + Math.sin(t * 2) * 0.05 * (1 - mv) + Math.sin(w - 1.2) * 0.1 * mv;
    this.tail[0].rotation.y = wag * (0.22 - mv * 0.1);
    this.tail[1].rotation.x = 0.16 * mv + Math.sin(w - 2) * 0.16 * mv;
    this.tail[1].rotation.y = Math.sin(t * (mv > 0.5 ? 6 : 2.4) - 0.9) * (0.28 - mv * 0.12);
  }

  /** Встать в позу галопа (фаза 0..2π) — покадровая съёмка для стаи духов (spectral.ts). */
  gallop(phase: number) {
    this.mv = 1;
    this.cr = 0;
    this.walk = phase;
    this.t = phase / 6;
    this.update(0, { moving: true, v: 9, windup: false, atk: 9 });
  }

  /** Гибель: лапы ещё перебирают и обмякают, голова и хвост падают. */
  die(d: number) {
    const lim = smooth01(d / 0.6);
    const kick = Math.sin(d * 17) * 0.35 * Math.max(0, 1 - Math.abs(d - 0.7) / 0.7);
    const to = (o: THREE.Object3D, x: number) => (o.rotation.x += (x - o.rotation.x) * 0.2);
    this.legs.forEach((l, i) => {
      to(l.hip, (l.front ? -0.5 : 0.3) + (i % 2 ? 0.2 : -0.1) + kick * (i % 2 ? 1 : -0.7));
      to(l.knee, (l.front ? -0.35 : 0.35) + (i % 2 ? 0.2 : 0));
      to(l.foot, (l.front ? 0.9 : -0.4) + (i % 2 ? 0.2 : 0));
    });
    this.body.position.set(0, -lim * 0.42, 0);
    this.body.rotation.set(0, 0, 0);
    this.loin.rotation.set(-0.15 * lim, 0.12 * lim, 0);
    this.neck.rotation.set(-0.25 * Math.sin(Math.min(1, d / 0.3) * Math.PI) + lim * 0.2, lim * 0.25, lim * 0.1);
    this.head.rotation.set(lim * 0.18, lim * 0.2, lim * 0.3);
    this.jaw.rotation.x = 0.5 * Math.min(1, d / 0.1) - lim * 0.2;
    this.tail[0].rotation.set(0.1 - lim * 0.2, lim * 0.35, 0);
    this.tail[1].rotation.set(0.1, lim * 0.3, 0);
  }
}

const INK = new THREE.Color(0x120e0c), EAR = new THREE.Color(0x8a5a4a), DEEP = new THREE.Color(0x0a4a5a);
const EYE_G = new THREE.SphereGeometry(0.026, 12, 9);
const EYE_M = toon(0xffffff, { emissive: 0xc8fbff, emissiveIntensity: 1.5 });

let marks: THREE.BufferGeometry | null = null;
/** Светящиеся завитки на лопатках духа: узкие ленты по поверхности тела. */
function markGeo(weigh: ReturnType<typeof boneWeights>): THREE.BufferGeometry {
  if (marks) return marks;
  // По самой шерсти: руны просвечивают поверх клочьев
  const h = new Sculpture([...hull(), ...shag(new Sculpture(hull()))]);
  const pos: number[] = [], idx: number[] = [], nor: number[] = [];
  for (const s of [-1, 1]) for (const [cz, cy, r0, a0, a1] of [[0.3, 0.86, 0.12, -0.6, 4.2], [-0.42, 0.84, 0.1, -0.4, 4.4], [-0.06, 0.93, 0.07, -0.8, 3.4]] as const) {
    const N = 22, base = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = a0 + (a1 - a0) * u, r = r0 * (1 - u * 0.75), w = 0.016 * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.05));
      for (const k of [-1, 1]) {
        const z = cz + Math.cos(a) * (r + w * k), y = cy + Math.sin(a) * (r + w * k);
        pos.push(s * (h.hit(0, y, z, 1, 0, 0, 0.6) + 0.012), y, z);
        nor.push(s, 0, 0);
      }
      if (i < N) {
        const q = base + i * 2;
        if (s < 0) idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
        else idx.push(q, q + 2, q + 1, q + 2, q + 3, q + 1);
      }
    }
  }
  marks = new THREE.BufferGeometry();
  marks.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  marks.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  marks.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  marks.setIndex(idx);
  // Руны лежат на шерсти и гнутся вместе с ней — веса костей те же, что у тела
  const si: number[] = [], sw: number[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    const w = weigh(pos[i], pos[i + 1], pos[i + 2]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = w.reduce((a, b) => a + b[1], 0);
    for (const [b, k] of w) si.push(b), sw.push(k / sum);
  }
  marks.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  marks.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return marks;
}

/** Лютый волк: три масти. */
export const DIRE_COATS: WolfCoat[] = [
  { key: 'grey', back: 0x3c3a3a, side: 0x7a746c, belly: 0xb8ac9a, tip: 0xd0c8ba },
  { key: 'dark', back: 0x1e1c1e, side: 0x4a4644, belly: 0x7e766c, tip: 0x9a948c },
  { key: 'brown', back: 0x3a2a1e, side: 0x7e6248, belly: 0xb89a78, tip: 0xd2b896 },
];
export const SPIRIT_COAT: WolfCoat = { key: 'spirit', back: 0x0f6f8c, side: 0x2fa9c0, belly: 0x9aeef4, tip: 0xd8fdff, ghost: true };
/** Стая призрачной охоты: светлее и проще — их сразу семеро. */
export const HUNT_COAT: WolfCoat = { key: 'hunt', back: 0x14909c, side: 0x3cc4c0, belly: 0x86ecdc, tip: 0xc8fff4, ghost: true, coarse: 1.7 };
