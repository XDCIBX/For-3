import * as THREE from 'three';
import { part } from './toon';
import { furTex } from './textures';
import { fine } from './details';
import { bake } from './bake';
import { Sculpture, beastEye, boneWeights, both, fbm3, noise3, sculpt, type BoneLine, type Clay, type V3 } from './sculpt';

/**
 * Кошка ночных крыш одной лепкой: узкая грудь, высокие лопатки, подобранный живот, длинный гибкий хвост. Ею сделаны спутник Тени
 * (roofcat.ts) и ночной зверь кукловода — та же кошка вчетверо больше, целиком из тени (umbrafx.ts).
 *
 * Начало координат — земля под серединой туловища, нос к +z, высота в холке 0,48. Поза сборки — стойка: в покое повороты нулевые.
 */

const ss = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const PEL: V3 = [0, 0.42, -0.2], CHE: V3 = [0, 0.43, 0.0], NECK: V3 = [0, 0.455, 0.215], HEAD: V3 = [0, 0.56, 0.3];
const FORE: V3[] = [[0.062, 0.4, 0.16], [0.07, 0.255, 0.115], [0.068, 0.085, 0.15], [0.068, 0.022, 0.172]];
const HIND: V3[] = [[0.06, 0.41, -0.22], [0.076, 0.27, -0.13], [0.072, 0.13, -0.265], [0.072, 0.022, -0.225]];
const TAIL: V3[] = [[0, 0.45, -0.315], [0, 0.47, -0.45], [0, 0.53, -0.57], [0, 0.63, -0.65], [0, 0.745, -0.66]];
const EAR: V3 = [0.05, 0.624, 0.297];

function tuft(a: V3, d: V3, len: number, r: number): Clay {
  const l = Math.hypot(...d) || 1;
  return { a, b: [a[0] + (d[0] / l) * len, a[1] + (d[1] / l) * len, a[2] + (d[2] / l) * len], r, r2: 0.004, k: 0.012 };
}

const BODY = (): Clay[] => {
  const list = both([
    // Грудь, поджарый живот, таз, хребет с высокими лопатками
    { a: [0, 0.395, 0.13], s: [0.088, 0.118, 0.15] },
    { a: [0, 0.4, -0.05], s: [0.074, 0.082, 0.17], k: 0.05 },
    { a: [0, 0.415, -0.22], s: [0.086, 0.1, 0.115], k: 0.04 },
    { a: [0, 0.475, 0.12], b: [0, 0.48, -0.24], r: 0.048, r2: 0.045, k: 0.04 },
    { a: [0.05, 0.47, 0.13], s: [0.034, 0.05, 0.06], rot: [0.3, 0, -0.25], k: 0.03 },
    // Шея
    { a: [0, 0.43, 0.2], b: [0, 0.545, 0.29], r: 0.078, r2: 0.058, k: 0.04 },
    { a: [0, 0.37, 0.24], b: [0, 0.5, 0.31], r: 0.05, r2: 0.044, k: 0.03 },
    // Передняя нога
    { a: [0.06, 0.41, 0.15], s: [0.04, 0.085, 0.062], rot: [0.3, 0, -0.1], k: 0.025 },
    { a: FORE[0], b: FORE[1], r: 0.044, r2: 0.031, k: 0.025 },
    { a: FORE[1], b: FORE[2], r: 0.029, r2: 0.0205, k: 0.015 },
    { a: [0.069, 0.215, 0.118], s: [0.026, 0.05, 0.03], k: 0.015 },
    { a: FORE[2], b: [0.068, 0.03, 0.158], r: 0.021, r2: 0.021, k: 0.01 },
    // Задняя: сильное бедро, голень, плюсна
    { a: [0.06, 0.375, -0.215], s: [0.045, 0.098, 0.088], rot: [-0.45, 0, 0.05], k: 0.03 },
    { a: [0.064, 0.36, -0.19], b: HIND[1], r: 0.058, r2: 0.036, k: 0.03 },
    { a: HIND[1], b: HIND[2], r: 0.035, r2: 0.0185, k: 0.015 },
    { a: HIND[2], b: [0.072, 0.03, -0.24], r: 0.019, r2: 0.0195, k: 0.01 },
    // Лапы
    ...[FORE[3], HIND[3]].flatMap((p): Clay[] => [
      { a: [p[0], 0.023, p[2] + 0.008], s: [0.027, 0.021, 0.033], k: 0.01 },
      ...[-1, 0, 1].map((i): Clay => ({ a: [p[0] + i * 0.0155, 0.018, p[2] + 0.034 - Math.abs(i) * 0.006], s: [0.0105, 0.0145, 0.0165], k: 0.005 })),
    ]),
    // Хвост: гладкий, к концу чуть толще, кончик загнут
    { a: TAIL[0], b: TAIL[1], r: 0.033, r2: 0.022, k: 0.03 },
    { a: TAIL[1], b: TAIL[2], r: 0.0225, r2: 0.0225, k: 0.02 },
    { a: TAIL[2], b: TAIL[3], r: 0.0225, r2: 0.024, k: 0.02 },
    { a: TAIL[3], b: TAIL[4], r: 0.024, r2: 0.012, k: 0.02 },
  ]);
  if (!fine()) return list;
  const h = new Sculpture(list);
  const rnd = (i: number, k = 0) => noise3(i * 1.7 + k * 9.1, k * 3.3, i * 0.37) * 0.5 + 0.5;
  // Шерсть прилегает: мелкие клочки на воротнике, груди, «штанах» и под животом
  for (let j = 0; j < 3; j++) for (let i = 0; i < 9; i++) {
    const a = -2.6 + (5.2 * (i + (j % 2) * 0.5)) / 9, z = 0.235 - j * 0.05, y = 0.44 - j * 0.022;
    const [dx, dy] = [Math.sin(a), Math.cos(a)];
    const R = h.hit(0, y, z, dx, dy, 0, 0.3) - 0.008;
    list.push(tuft([dx * R, y + dy * R, z], [dx * 0.35, dy * 0.3 - 0.45, -0.9], 0.055 + 0.02 * rnd(i, j), 0.014));
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) list.push(tuft([s * (0.07 + 0.012 * Math.sin(i)), 0.4 - i * 0.04, -0.285 + i * 0.022], [s * 0.15, -0.8, -0.5], 0.05, 0.013));
    for (let i = 0; i < 3; i++) list.push(tuft([s * 0.066, 0.3 - i * 0.03, 0.085], [s * 0.1, -0.85, -0.45], 0.036, 0.01));
  }
  for (let i = 0; i < 6; i++) list.push(tuft([((i % 3) - 1) * 0.03, 0.4 - Math.floor(i / 3) * 0.05, 0.262 - Math.floor(i / 3) * 0.012], [((i % 3) - 1) * 0.05, -1, 0.02], 0.06, 0.015));
  return list;
};

/** Голова в осях кости: круглый череп, короткая морда, скулы, впадины глаз. */
const HEADCLAY = (): Clay[] => {
  const list = both([
    { a: [0, 0.02, 0.01], s: [0.073, 0.066, 0.076] },
    { a: [0, 0.042, 0.045], s: [0.05, 0.034, 0.045], k: 0.02 },
    { a: [0.034, 0.0, 0.05], s: [0.036, 0.034, 0.036], k: 0.02 },
    { a: [0, 0.004, 0.07], s: [0.022, 0.024, 0.034], k: 0.018 },
    { a: [0.016, -0.018, 0.088], s: [0.0195, 0.0165, 0.021], k: 0.008 },
    { a: [0, -0.034, 0.072], s: [0.02, 0.0125, 0.026], k: 0.01 },
    { a: [0, 0.0015, 0.1065], s: [0.0098, 0.0068, 0.007], k: 0.004 },
    // Глазницы и веки
    { a: [0.033, 0.022, 0.078], r: 0.0185, k: 0.008, cut: true },
    { a: [0.02, 0.0455, 0.082], b: [0.05, 0.046, 0.063], r: 0.0065, r2: 0.0065, k: 0.009 },
    { a: [0.019, 0.007, 0.088], b: [0.05, 0.014, 0.068], r: 0.005, r2: 0.0055, k: 0.006 },
    // Основания ушей
    { a: [0.046, 0.06, -0.01], s: [0.026, 0.016, 0.022], k: 0.03 },
    // Рот
    { a: [0.002, -0.0235, 0.103], b: [0.03, -0.029, 0.078], r: 0.0028, r2: 0.003, k: 0.003, cut: true },
  ]);
  if (fine()) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) list.push(tuft([s * (0.06 + 0.004 * (i % 2)), 0.008 - i * 0.014, 0.03 - i * 0.006], [s * 0.7, -0.35 - i * 0.12, -0.7], 0.042, 0.011));
  return list;
};
const EARCLAY = (): Clay[] => [
  { a: [0.002, -0.004, 0], b: [0.022, 0.066, -0.008], r: 0.035, r2: 0.004, k: 0.01 },
  { a: [-0.022, -0.004, 0.0], b: [0.018, 0.056, -0.005], r: 0.016, r2: 0.005, k: 0.014 },
  { a: [0.03, -0.006, -0.004], b: [0.024, 0.05, -0.006], r: 0.014, r2: 0.004, k: 0.014 },
  { a: [0.006, 0.006, 0.026], b: [0.021, 0.052, 0.008], r: 0.025, r2: 0.004, k: 0.006, cut: true },
];

export interface CatCoat { key: string; back: number; side: number; belly: number; tip: number; eye: number; eye2: number }
const COAT: CatCoat = { key: 'roof', back: 0x1b1a26, side: 0x262534, belly: 0x3b394c, tip: 0xaab6dc, eye: 0xffb020, eye2: 0xfff0a0 };

/** Поза: всё — плавные доли, углы считает сама кошка. */
export interface CatPose {
  t: number;
  /** Фаза шага (в оборотах), насколько идёт и насколько скачет. */
  ph: number;
  mv: number;
  run: number;
  sit: number;
  /** Припала к земле перед прыжком; летит вытянувшись; приземлилась и сжалась. */
  crouch: number;
  reach: number;
  land: number;
  /** Поворот головы вбок и вниз, насколько бьёт хвост, выгнутая спина, лапа у морды. */
  look: number;
  nod: number;
  lash: number;
  arch: number;
  wash: number;
}
export const catPose = (): CatPose => ({ t: 0, ph: 0, mv: 0, run: 0, sit: 0, crouch: 0, reach: 0, land: 0, look: 0, nod: 0, lash: 0, arch: 0, wash: 0 });

export interface CatLeg { hip: THREE.Group; knee: THREE.Group; foot: THREE.Group; front: boolean; side: number }

export class CatBody {
  readonly group = new THREE.Group();
  readonly pelvis = new THREE.Group();
  readonly chest = new THREE.Group();
  readonly neck = new THREE.Group();
  readonly head = new THREE.Group();
  readonly ears: THREE.Group[] = [];
  readonly tail: THREE.Group[] = [];
  readonly eyes: THREE.Object3D[] = [];
  /** Передние левая и правая, задние левая и правая. */
  readonly legs: CatLeg[] = [];

  /** night — без глазных яблок и усов: у зверя из тени глаза свои (umbrafx.ts). */
  constructor(coat: CatCoat = COAT, night = false) {
    const bone = (o: THREE.Group, parent: THREE.Object3D, at: V3, from: V3 = [0, 0, 0]) => {
      o.userData.anim = true;
      o.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
      parent.add(o);
      return o;
    };
    bone(this.pelvis, this.group, PEL);
    bone(this.chest, this.pelvis, CHE, PEL);
    bone(this.neck, this.chest, NECK, CHE);
    bone(this.head, this.neck, HEAD, NECK);
    const rig: { bone: THREE.Object3D; line: BoneLine }[] = [
      { bone: this.pelvis, line: { p: [[0, 0.42, -0.1], [0, 0.42, -0.29]], r: 0.09 } },
      { bone: this.chest, line: { p: [[0, 0.41, 0.06], [0, 0.4, 0.17]], r: 0.11 } },
      { bone: this.neck, line: { p: [[0, 0.465, 0.235], [0, 0.53, 0.28]], r: 0.07 } },
    ];
    for (let i = 0; i < 4; i++) {
      const g = bone(new THREE.Group(), i ? this.tail[i - 1] : this.pelvis, TAIL[i], i ? TAIL[i - 1] : PEL);
      this.tail.push(g);
      rig.push({ bone: g, line: { p: [TAIL[i], TAIL[i + 1]], r: 0.028 } });
    }
    for (const front of [true, false]) for (const s of [-1, 1]) {
      const J = (front ? FORE : HIND).map((p): V3 => [p[0] * s, p[1], p[2]]);
      const hip = bone(new THREE.Group(), front ? this.chest : this.pelvis, J[0], front ? CHE : PEL);
      const knee = bone(new THREE.Group(), hip, J[1], J[0]);
      const foot = bone(new THREE.Group(), knee, J[2], J[1]);
      this.legs.push({ hip, knee, foot, front, side: s });
      rig.push(
        { bone: hip, line: { p: [[J[0][0], J[0][1] - 0.05, J[0][2]], J[1]], r: 0.046 } },
        { bone: knee, line: { p: [J[1], J[2]], r: 0.03 } },
        { bone: foot, line: { p: [J[2], J[3], [J[3][0], 0.016, J[3][2] + 0.04]], r: 0.026 } },
      );
    }
    const C = { back: new THREE.Color(coat.back), side: new THREE.Color(coat.side), belly: new THREE.Color(coat.belly), tip: new THREE.Color(coat.tip) };
    const fur = (c: THREE.Color, x: number, y: number, z: number, open: number, up: number, low: number) => {
      c.copy(C.side).lerp(C.back, up).lerp(C.belly, low);
      // Тигровые полосы чуть темнее шерсти — видны только вблизи
      const stripe = ss(Math.sin(z * 62 + Math.abs(x) * 26 + fbm3(x * 9, y * 9, z * 9) * 5), 0.25, 0.85);
      c.multiplyScalar(1 - stripe * 0.35 * (1 - low * 0.6) + noise3(x * 90, y * 90, z * 24) * 0.14);
      c.lerp(C.tip, Math.max(0, open - 0.72) * 1.5);
    };
    const O = { map: fine() ? furTex() : undefined, rough: 0.72, outline: false as const };
    const flesh = part(
      sculpt(`cat|${coat.key}`, BODY, {
        cell: 0.0108, col: 0xffffff, uv: 5, ao: 0.7, reach: 0.035, floor: 0,
        bump: (x, y, z) => noise3(x * 70, y * 70, z * 20) * 0.0016 * ss(y, 0.05, 0.16),
        paint: (c, x, y, z, _n, open) => {
          const w = fbm3(x * 14, y * 12, z * 9) * 0.05;
          fur(c, x, y, z, open, ss(y + w, 0.42, 0.5), Math.max(1 - ss(y + w + Math.abs(x) * 0.4, 0.33, 0.39), ss(z + w, 0.2, 0.27) * (1 - ss(y, 0.42, 0.5))) * 0.8);
          // Белые носочки и кончик хвоста
          const sock = 1 - ss(y + w * 0.3, 0.05, 0.075);
          const end = ss(y, 0.69, 0.72) * (1 - ss(z, -0.6, -0.5));
          c.lerp(C.tip, Math.max(sock * 0.85, end * 0.9));
        },
        weights: boneWeights(rig.map((r) => r.line), 7),
      }), 0xffffff, O);
    flesh.userData.bones = rig.map((r) => r.bone);
    this.group.add(flesh);

    const H = this.head;
    H.add(part(sculpt(`catHead|${coat.key}`, HEADCLAY, {
      cell: 0.0056, col: 0xffffff, uv: 7, ao: 0.7, reach: 0.018,
      paint: (c, x, y, z, _n, open) => {
        const ax = Math.abs(x);
        fur(c, x, y, z, open, ss(y, 0.03, 0.06), Math.max((1 - ss(y, -0.022, -0.008)) * ss(z, 0.02, 0.05), 0) * 0.7);
        // Месяц на лбу, тёмный нос и обводка глаз
        const mx = x, my = y - 0.056;
        if (z > 0.03 && Math.hypot(mx, my) < 0.0155 && Math.hypot(mx, my - 0.0085) > 0.013) c.lerp(C.tip, 0.9);
        c.lerp(NOSE, 1 - ss(Math.hypot(x, y - 0.002, z - 0.11), 0.0095, 0.0125));
        c.lerp(DARK, (1 - ss(Math.hypot(ax - 0.033, y - 0.022, z - 0.074), 0.017, 0.026)) * 0.85);
      },
    }), 0xffffff, O));
    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(s * 0.031, 0.022, 0.0665);
      e.rotation.set(0.03, s * 0.42, 0);
      e.userData.anim = true;
      if (!night) e.add(part(beastEye(0.0168, coat.eye, coat.eye2, { slit: true, glow: 1.5, white: coat.eye }), 0xffffff, { rough: 0.1, outline: false }));
      H.add(e);
      this.eyes.push(e);
      const ear = bone(new THREE.Group(), H, [EAR[0] * s, EAR[1] - HEAD[1], EAR[2] - HEAD[2]]);
      const g = part(sculpt(`catEar${s}|${coat.key}`, () => EARCLAY().map((c) => ({ ...c, a: [c.a[0] * s, c.a[1], c.a[2]] as V3, b: c.b && ([c.b[0] * s, c.b[1], c.b[2]] as V3) })), {
        cell: 0.0052, col: coat.back, uv: 7, ao: 0.6, reach: 0.014,
        paint: (c, _x, y, z, n, open) => {
          if (n.z > 0.15 && open < 0.72) c.lerp(INNER, 0.7);
          c.lerp(C.tip, ss(y, 0.05, 0.068) * 0.5 + Math.max(0, open - 0.8) * 0.6 * ss(z, -0.01, 0.01));
        },
      }), 0xffffff, O);
      ear.add(g);
      this.ears.push(ear);
      if (fine() && !night) {
        // Усы
        const w = new THREE.Group();
        for (let i = 0; i < 3; i++) w.add(part(WHISKER, 0xe8ecff, { outline: false, pos: [s * 0.026, -0.016 + i * 0.0045, 0.092], rot: [0.1, s * (Math.PI / 2 + 0.35 + i * 0.1), s * (0.2 - i * 0.16)] }));
        H.add(w);
      }
    }
  }

  bake() {
    bake(this.group);
  }

  pose(p: CatPose) {
    const { t, mv, run, sit, crouch, reach, land } = p;
    const calm = (1 - mv) * (1 - sit);
    const w = p.ph * Math.PI * 2;
    const breath = Math.sin(t * 2.3) * (1 - mv);
    const P = this.pelvis;
    const bound = Math.sin(w - 0.6) * run * mv;
    const down = crouch * 0.115 + land * 0.15;
    // Сидя — таз на земле, спина круто вверх
    const pitch = lerp(0, -0.64, sit) - crouch * 0.05 - reach * 0.26 + land * 0.22 + Math.cos(w - 0.6) * -0.13 * run * mv + p.arch * -0.1;
    P.position.set(0, lerp(0.42, 0.172, sit) - down + bound * 0.035 + Math.abs(Math.sin(w)) * 0.008 * (1 - run) * mv, -0.2 - sit * 0.02 - crouch * 0.03);
    P.rotation.set(pitch, Math.sin(w) * 0.07 * (1 - run) * mv, Math.sin(t * 9) * 0.03 * crouch);
    // В скачке спина складывается и распрямляется, при испуге выгибается горбом
    const flex = Math.sin(w + 0.5) * run * mv;
    const chest = flex * 0.3 + reach * 0.16 - land * 0.12 - sit * 0.1 + crouch * 0.14 + p.arch * 0.42;
    this.chest.rotation.set(chest + breath * 0.008, -Math.sin(w) * 0.05 * (1 - run) * mv + p.look * 0.12, 0);
    const total = pitch + chest;
    this.neck.rotation.set(-total * 0.62 + p.nod * 0.5 + 0.12 * mv + crouch * 0.28 - reach * 0.1 + p.wash * 0.35, p.look * 0.45, 0);
    this.head.rotation.set(-total * 0.34 + p.nod * 0.5 - 0.08 * mv - crouch * 0.2 + p.wash * (0.45 + Math.sin(t * 7) * 0.16), p.look * 0.55 + p.wash * 0.3, Math.sin(t * 0.6) * 0.05 * calm + p.look * 0.12);
    for (const l of this.legs) {
      const ga = w + (l.front ? 0 : Math.PI * 0.85) + (l.side > 0 ? 0.4 : 0);
      const tr = w + (l.front === l.side > 0 ? 0 : Math.PI);
      const sh = Math.sin(ga) * run + Math.sin(tr) * (1 - run);
      const fold = Math.max(0, Math.cos(ga)) * run + Math.max(0, Math.cos(tr)) * (1 - run);
      const amp = (0.42 + run * 0.42) * mv, F = fold * (0.55 + run * 0.6) * mv;
      const k = crouch + land * 0.9;
      if (l.front) {
        const lift = l.side > 0 ? p.wash : 0;
        l.hip.rotation.set(-total * (1 - mv) * (1 - reach) + -sh * amp - reach * 1.25 + k * 0.42 - lift * 1.0 + p.arch * 0.1, 0, l.side * (crouch * 0.1 - sit * 0.03) - lift * 0.18);
        l.knee.rotation.x = -F * 0.8 + reach * 0.35 - k * 1.1 - lift * 1.5;
        l.foot.rotation.x = F * 1.6 + reach * 0.35 + k * 0.7 + lift * (0.6 + Math.sin(t * 7) * 0.3);
      } else {
        l.hip.rotation.set(-pitch * (1 - mv) * (1 - sit) * (1 - reach) - sh * amp - F * 0.15 + reach * 0.95 - k * 0.62 - sit * 0.6, 0, l.side * (sit * 0.28 + crouch * 0.12));
        l.knee.rotation.x = F * 0.8 + reach * 0.25 + k * 1.05 + sit * 1.06;
        l.foot.rotation.x = -F * 0.9 + reach * 0.35 - k * 0.45 - sit * 1.02;
      }
    }
    // Хвост: в покое — вопросительный знак, на бегу — руль, перед прыжком бьёт из стороны в сторону, сидя обвивает лапы
    const swish = Math.sin(t * lerp(1.3, 7.5, p.lash)) * lerp(0.16, 0.42, p.lash);
    this.tail.forEach((b, i) => {
      const lag = Math.sin(t * lerp(1.3, 7.5, p.lash) - i * 0.75) * lerp(0.16, 0.42, p.lash);
      b.rotation.set(
        (i ? 0.06 * Math.sin(t * 1.1 - i) : -0.1) * (1 - mv) - mv * run * (i ? 0.34 : 0.1) - reach * (i ? 0.3 : 0.1) + crouch * (i ? -0.25 : -0.25) + p.arch * (i ? 0.1 : 0.9) + sit * [0.42, -0.24, -0.44, -0.72][i],
        (i ? lag : swish) * (1 - sit * 0.6) + sit * [0.8, 0.8, 0.75, 0.6][i],
        0,
      );
    });
    this.ears.forEach((e, i) => {
      const s = i ? 1 : -1;
      const tw = Math.max(0, Math.sin(t * 0.8 + i * 2.1)) ** 30 * 0.5;
      // Уши прижаты в броске
      const flat = Math.min(1, reach + crouch * 0.35 + p.arch * 0.9);
      e.rotation.set(-flat * 0.7, tw * s, -s * (flat * 0.45 + tw * 0.3));
    });
  }
}

const NOSE = new THREE.Color(0x6a4a5a), DARK = new THREE.Color(0x0c0b12), INNER = new THREE.Color(0x7a5a70);
const WHISKER = new THREE.CylinderGeometry(0.0004, 0.0011, 0.085, 4).rotateX(Math.PI / 2).translate(0, 0, 0.0425);
