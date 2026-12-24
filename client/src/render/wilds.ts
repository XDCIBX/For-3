import * as THREE from 'three';
import { G, part } from './toon';
import { lathe } from './forge';
import { furTex, hairTex } from './textures';
import { furRing } from './garments';
import { fine } from './details';
import { smooth01, type Creature, type CreatureInput } from './dragons';

/**
 * Звери открытого мира: лютый волк (стая) и вепрь. Четвероногие с той же схемой, что у дракончиков:
 * тело, шея-голова с челюстью, ноги и хвост — кости одного скелета (склейка в mobs.ts).
 */

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  front: boolean;
  side: number;
  /** Поза стоя: задняя нога — бедро вперёд, голень назад (скакательный сустав), передняя — прямая. */
  hip0: number;
  knee0: number;
}

interface LegOpt {
  upper: number;
  lower: number;
  r: number;
  col: number;
  foot: number;
  front: boolean;
  /** Лапа с пальцами (волк) или раздвоенное копыто (вепрь). */
  paw: boolean;
  map?: THREE.Texture;
}

function leg(parent: THREE.Group, x: number, y: number, z: number, o: LegOpt): Leg {
  const { upper, lower, r, col, foot, front, paw, map } = o;
  const hip = new THREE.Group();
  hip.position.set(x, y, z);
  hip.userData.anim = true;
  // Мышца бедра/плеча — нога не «палка», а сужается от туловища к лапе
  hip.add(part(G.sphere(r * 1.3, 10, 8), col, { pos: [0, -upper * 0.2, front ? 0.02 : -r * 0.35], scale: [0.8, 1.45, 1.1], map, outline: 0.02 }));
  hip.add(part(G.cyl(r * 1.2, r * 0.78, upper, 12), col, { pos: [0, -upper / 2, 0], scale: [1, 1, 1.2], map, outline: 0.02 }));
  const knee = new THREE.Group();
  knee.position.y = -upper;
  knee.userData.anim = true;
  knee.add(part(G.sphere(r * 0.8, 8, 6), col, { outline: false, map }));
  knee.add(part(G.cyl(r * 0.76, r * 0.52, lower, 12), col, { pos: [0, -lower / 2, 0], map, outline: 0.02 }));
  // Стопа держится горизонтально: компенсируем наклон бедра и голени
  const ft = new THREE.Group();
  ft.position.y = -lower;
  if (paw) {
    ft.add(part(G.sphere(r * 0.85, 10, 6), foot, { pos: [0, -r * 0.35, r * 0.35], scale: [1.1, 0.55, 1.45], outline: 0.015 }));
    for (const k of [-1, 0, 1]) ft.add(part(G.sphere(r * 0.32, 6, 4), foot, { pos: [k * r * 0.45, -r * 0.42, r * 1.05], scale: [1, 0.7, 1.2], outline: false }));
  } else {
    for (const sd of [-1, 1]) ft.add(part(G.cyl(r * 0.32, r * 0.42, r * 0.7, 6), foot, { pos: [sd * r * 0.25, -r * 0.3, r * 0.15], rot: [0.25, 0, 0], outline: 0.012 }));
  }
  knee.add(ft);
  hip.add(knee);
  parent.add(hip);
  const hip0 = front ? 0.06 : -0.38;
  const knee0 = front ? -0.1 : 0.72;
  ft.rotation.x = -(hip0 + knee0);
  hip.rotation.x = hip0;
  knee.rotation.x = knee0;
  return { hip, knee, front, side: Math.sign(x), hip0, knee0 };
}

/** Лютый волк: косматая серая шкура, грива на загривке, жёлтые глаза, оскал. */
class DireWolf implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private tail = new THREE.Group();
  private legs: Leg[] = [];
  private walk = Math.random() * 10;
  private t = Math.random() * 10;

  constructor() {
    const fur = [0x7a7570, 0x5e5a56, 0x8a7a66][Math.floor(Math.random() * 3)];
    const dark = new THREE.Color(fur).multiplyScalar(0.6).getHex();
    const belly = new THREE.Color(fur).lerp(new THREE.Color(0xe8dcc8), 0.45).getHex();
    // Мех: на high/ultra — фактура шерсти (hairTex даёт «доски») и кольца прядей по телу
    const map = fine() ? furTex() : hairTex();
    const g = this.group;
    g.add(this.body);
    this.body.position.y = 0.95;
    for (const o of [this.body, this.head, this.jaw, this.tail]) o.userData.anim = true;
    const B = this.body;
    // Туловище: глубокая грудь, поджарый живот
    B.add(part(G.capsule(0.3, 0.7), fur, { rot: [Math.PI / 2, 0, 0], scale: [0.85, 1, 1], map, outline: 0.03 }));
    B.add(part(G.sphere(0.36, 14, 10), fur, { pos: [0, 0.04, 0.32], scale: [0.85, 0.95, 0.9], map, outline: false }));
    B.add(part(G.sphere(0.25, 12, 8), belly, { pos: [0, -0.16, 0.25], scale: [0.8, 0.6, 1.4], map, outline: false }));
    // Круп и шея: туловище не «бревно», а грудь → поджарый живот → бёдра; шея-грива к голове
    B.add(part(G.sphere(0.28, 12, 8), fur, { pos: [0, 0.02, -0.38], scale: [0.95, 0.95, 1.1], map, outline: false }));
    B.add(part(G.cyl(0.17, 0.26, 0.42, 10), fur, { pos: [0, 0.14, 0.58], rot: [1.0, 0, 0], map, outline: false }));
    // Грива на загривке и вдоль хребта
    for (let i = 0; i < 9; i++) {
      const z = 0.55 - i * 0.12;
      const h = 0.3 - i * 0.022;
      B.add(part(G.cone(0.1, h, 5), i < 4 ? dark : fur, { pos: [0, 0.27 - i * 0.012, z], rot: [-0.9 - i * 0.05, 0, 0], map, outline: false }));
    }
    if (fine()) for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) B.add(part(G.cone(0.05, 0.17, 5), fur, { pos: [sd * 0.24, 0.02 - i * 0.04, 0.42 - i * 0.12], rot: [-0.9, 0, sd * 2.4], map, outline: false }));
    if (fine()) {
      // Пряди шерсти кольцами вдоль тела, стекают к хвосту: густой воротник, спина, круп
      const ring = (key: string, r: number, n: number, len: number, w: number, z: number, y: number, col: number, o: Parameters<typeof furRing>[5] = {}) =>
        B.add(part(furRing(key, r, n, len, w, { flare: 0.1, curl: 0.05, zScale: 1, jitter: 0.3, ...o }), col, { pos: [0, y, z], rot: [Math.PI / 2, 0, 0], scale: [0.95, 1, 1], map, outline: false }));
      ring('dwRuff', 0.27, 18, 0.34, 0.11, 0.62, 0.14, dark, { flare: 0.3, seed: 2 });
      ring('dwRuff2', 0.31, 16, 0.32, 0.12, 0.48, 0.08, fur, { flare: 0.22, seed: 3, offset: 0.5, arc0: Math.PI * 0.25, arcLen: Math.PI * 1.5 });
      ring('dwChest', 0.33, 15, 0.3, 0.12, 0.26, 0.04, fur, { seed: 4, arc0: Math.PI * 0.3, arcLen: Math.PI * 1.4 });
      ring('dwBack', 0.29, 14, 0.3, 0.12, 0.0, 0.02, dark, { seed: 5, offset: 0.5, arc0: Math.PI * 0.4, arcLen: Math.PI * 1.2 });
      ring('dwHaunch', 0.27, 14, 0.28, 0.12, -0.26, 0.02, fur, { seed: 6, arc0: Math.PI * 0.35, arcLen: Math.PI * 1.3 });
      // Светлая шерсть на груди свисает вниз
      B.add(part(furRing('dwBib', 0.14, 9, 0.22, 0.07, { flare: 0.25, seed: 7, arc0: -Math.PI * 0.4, arcLen: Math.PI * 0.8 }), belly, { pos: [0, -0.08, 0.52], map, outline: false }));
    }
    // Голова: широкий череп, длинная морда, уши торчком, челюсть с клыками
    this.head.position.set(0, 0.22, 0.72);
    const H = this.head;
    H.add(part(G.sphere(0.22, 14, 10), fur, { scale: [1.0, 0.88, 1.1], map, outline: 0.02 }));
    // Морда сужается к носу, щёки переходят в неё плавно
    H.add(part(G.cyl(0.07, 0.13, 0.36, 10), fur, { pos: [0, -0.05, 0.27], rot: [Math.PI / 2, 0, 0], scale: [1.1, 1, 0.8], map, outline: 0.02 }));
    for (const sd of [-1, 1]) H.add(part(G.sphere(0.1, 8, 6), fur, { pos: [sd * 0.12, -0.06, 0.08], scale: [0.8, 0.9, 1.2], map, outline: false }));
    H.add(part(G.sphere(0.055, 8, 6), 0x1a1614, { pos: [0, 0.01, 0.45], outline: false }));
    for (const sd of [-1, 1]) {
      H.add(part(G.cone(0.08, 0.22, 4), dark, { pos: [sd * 0.13, 0.22, -0.04], rot: [-0.2, 0, -sd * 0.25], outline: 0.015 }));
      H.add(part(G.sphere(0.04, 8, 6), 0xffd040, { pos: [sd * 0.1, 0.07, 0.19], emissive: 0xffa010, emissiveIntensity: 0.8, outline: false }));
      H.add(part(G.box(0.08, 0.02, 0.03), 0x1a1614, { pos: [sd * 0.1, 0.12, 0.19], rot: [0, 0, sd * 0.4], outline: false }));
      for (const z of [0.36, 0.3]) H.add(part(G.cone(0.016, 0.07, 4), 0xf4ecd8, { pos: [sd * 0.07, -0.12, z], rot: [Math.PI, 0, 0], outline: false }));
    }
    this.jaw.position.set(0, -0.1, 0.12);
    this.jaw.add(part(G.box(0.17, 0.06, 0.3), dark, { pos: [0, -0.02, 0.15], outline: 0.015 }));
    this.jaw.add(part(G.box(0.12, 0.02, 0.24), 0x8a2a2a, { pos: [0, 0.02, 0.15], outline: false }));
    H.add(this.jaw);
    this.mouth.position.set(0, -0.08, 0.45);
    H.add(this.mouth);
    B.add(H);
    // Хвост
    this.tail.position.set(0, 0.1, -0.62);
    this.tail.add(part(G.sphere(0.09, 12, 10), fur, { pos: [0, -0.16, -0.2], rot: [0.84, 0, 0], scale: [1, 3.3, 1], map, outline: false }));
    if (fine())
      // Пряди стекают вдоль хвоста к кончику, кольцо за кольцом
      for (let i = 0; i < 5; i++) {
        const k = i / 4;
        this.tail.add(part(furRing(`dwTail${i}`, [0.05, 0.075, 0.08, 0.06, 0.025][i], 9, 0.2 - Math.abs(k - 0.5) * 0.06, 0.07, { flare: 0.3, jitter: 0.4, seed: 11 + i, offset: i % 2 ? 0.5 : 0 }), i % 2 ? dark : fur, { pos: [0, 0.02 - k * 0.28, 0.0 - k * 0.312], rot: [0.84, 0, 0], map, outline: false }));
      }
    B.add(this.tail);
    for (const [x, z, f] of [[-0.18, 0.42, true], [0.18, 0.42, true], [-0.17, -0.42, false], [0.17, -0.42, false]] as const) {
      this.legs.push(leg(B, x, -0.1, z, { upper: f ? 0.42 : 0.45, lower: f ? 0.38 : 0.42, r: 0.085, col: f ? fur : dark, foot: 0x3a3430, front: f, paw: true, map }));
    }
    g.scale.setScalar(1.12);
  }

  private mv = 0;
  private cr = 0;

  update(dt: number, s: CreatureInput) {
    this.t += dt;
    const t = this.t;
    this.mv += ((s.moving ? 1 : 0) - this.mv) * Math.min(1, dt * 9);
    this.cr += ((s.windup ? 1 : 0) - this.cr) * Math.min(1, dt * 16);
    const mv = this.mv;
    const v = s.moving ? Math.max(2, s.v ?? 4) : 3;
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
      // Галоп: пары передних и задних с малым сдвигом, корпус то сжимается, то вытягивается; рысь — по диагонали
      const ga = w + (l.front ? 0 : Math.PI * 0.85) + (l.side > 0 ? 0.45 : 0);
      const tr = w + (l.front === l.side > 0 ? 0 : Math.PI);
      const sh = Math.sin(ga) * run + Math.sin(tr) * (1 - run);
      const fold = Math.max(0, Math.cos(ga)) * run + Math.max(0, Math.cos(tr)) * (1 - run);
      const amp = (0.42 + run * 0.4) * mv;
      const air = reach * (l.front ? -0.95 : 0.75);
      l.hip.rotation.x = l.hip0 - sh * amp + air + cr * (l.front ? -0.5 : -0.35);
      l.knee.rotation.x = l.knee0 + (l.front ? 1 : 0.8) * fold * (0.6 + run * 0.55) * mv + cr * (l.front ? 0.75 : 0.6) - reach * (l.front ? 0.1 : 0.5);
    }
    const bob = Math.sin(w - 0.6);
    this.body.position.y = 0.95 + (bob * 0.09 * run + Math.abs(Math.sin(w)) * 0.03 * (1 - run)) * mv - cr * 0.2 + lunge * 0.22;
    this.body.position.z = reach * 0.6 - cr * 0.18;
    this.body.rotation.x = -Math.cos(w - 0.6) * 0.13 * run * mv + cr * 0.1 - reach * 0.22;
    this.body.rotation.z = Math.sin(t * 0.9) * 0.02 * (1 - mv);
    this.head.rotation.x = cr * 0.12 - reach * 0.12 + Math.cos(w - 0.9) * 0.12 * run * mv + Math.sin(t * 2) * 0.04 * (1 - mv) - 0.05 * mv;
    this.head.rotation.y = Math.sin(t * 0.7) * 0.25 * (1 - mv) * (1 - cr) + shake;
    this.head.rotation.z = shake * 0.7;
    this.jaw.rotation.x = cr * 0.3 + Math.sin(t * 40) * 0.02 * cr + (a < 0.13 ? 0.85 * Math.min(1, a / 0.05) : a < 0.2 ? 0.05 : 0) + mv * (0.12 + Math.sin(w) * 0.05) + 0.05;
    this.tail.rotation.x = 0.25 * mv + cr * 0.35 - reach * 0.4 + Math.sin(t * 2) * 0.1 * (1 - mv) + Math.sin(w - 1.2) * 0.12 * mv;
    this.tail.rotation.y = Math.sin(t * (mv > 0.5 ? 6 : 2.4)) * (0.3 - mv * 0.12);
  }

  die(_dt: number, d: number) {
    // Лапы ещё перебирают и обмякают, голова падает, язык пасти открыт, хвост опускается
    const lim = smooth01(d / 0.6);
    const kick = Math.sin(d * 17) * 0.35 * Math.max(0, 1 - Math.abs(d - 0.7) / 0.7);
    this.legs.forEach((l, i) => {
      l.hip.rotation.x += ((l.front ? -0.55 : 0.35) + (i % 2 ? 0.22 : -0.1) + kick * (i % 2 ? 1 : -0.7) - l.hip.rotation.x) * 0.22;
      l.knee.rotation.x += (l.knee0 + (l.front ? 0.9 : 0.35) + (i % 2 ? 0.25 : 0) - l.knee.rotation.x) * 0.2;
    });
    this.body.position.set(0, 0.95 - lim * 0.5, 0);
    this.body.rotation.set(0, 0, 0);
    this.head.rotation.set(-0.25 * Math.sin(Math.min(1, d / 0.3) * Math.PI) + lim * 0.35, lim * 0.3, lim * 0.35);
    this.jaw.rotation.x = 0.55 * Math.min(1, d / 0.1) - lim * 0.2;
    this.tail.rotation.set(0.1 - lim * 0.25, lim * 0.5, 0);
  }
}

/** Вепрь: бочкообразная туша в щетине, гребень на хребте, огромные клыки, рыло-пятачок. */
class Boar implements Creature {
  readonly group = new THREE.Group();
  readonly mouth = new THREE.Object3D();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private tail = new THREE.Group();
  private legs: Leg[] = [];
  private walk = Math.random() * 10;
  private t = Math.random() * 10;

  constructor() {
    const hide = 0x5a4232;
    const dark = 0x3a2a20;
    const map = fine() ? furTex() : hairTex();
    const g = this.group;
    g.add(this.body);
    this.body.position.y = 0.82;
    for (const o of [this.body, this.head, this.tail]) o.userData.anim = true;
    const B = this.body;
    // Туша одной лепкой: круглый зад, бочка, мощная холка, сужение к шее
    const trunk: [number, number][] = [[0, -0.685], [0.09, -0.675], [0.17, -0.65], [0.29, -0.55], [0.375, -0.38], [0.42, -0.14], [0.44, 0.1], [0.45, 0.32], [0.41, 0.52], [0.32, 0.7], [0.22, 0.82], [0, 0.88]];
    B.add(part(lathe('boarTrunk', trunk, 24), hide, { rot: [Math.PI / 2, 0, 0], scale: [0.86, 1, 0.94], map, outline: 0.03 }));
    B.add(part(G.sphere(0.36, 14, 10), hide, { pos: [0, 0.16, 0.3], scale: [0.8, 0.9, 1.15], map, outline: false }));
    if (fine()) {
      // Щетина: косматая грива от холки к крупу и редкие пряди по бокам — всё стекает к хвосту
      const ring = (key: string, r: number, n: number, len: number, w: number, z: number, y: number, col: number, arc: number, flare: number, seed: number) =>
        B.add(part(furRing(key, r, n, len, w, { flare, curl: 0.05, jitter: 0.45, seed, arc0: Math.PI * (1 - arc), arcLen: Math.PI * 2 * arc }), col, { pos: [0, y, z], rot: [Math.PI / 2, 0, 0], scale: [0.88, 1, 1], map, outline: false }));
      for (let i = 0; i < 9; i++) {
        const k = i / 8;
        const z = 0.62 - k * 1.08;
        const r = [0.36, 0.41, 0.45, 0.46, 0.44, 0.42, 0.38, 0.32, 0.25][i];
        ring(`boMane${i}`, r, 7, 0.24 - Math.abs(k - 0.3) * 0.08, 0.07, z, 0.03 + Math.max(0, 0.06 - Math.abs(k - 0.3) * 0.15), i % 2 ? dark : 0x4a362a, 0.13, 0.75, 31 + i);
        if (i % 2 === 0 && i < 8) ring(`boSide${i}`, r * 0.96, 15, 0.22, 0.09, z - 0.04, 0, hide, 0.36, 0.1, 51 + i);
      }
    } else
      for (let i = 0; i < 11; i++) {
        const z = 0.6 - i * 0.12;
        B.add(part(G.cone(0.07, 0.24 - Math.abs(i - 3) * 0.012, 4), dark, { pos: [0, 0.43 - Math.abs(i - 3) * 0.015, z], rot: [-0.5, 0, 0], map, outline: false }));
      }
    // Голова клином, рыло-пятачок, клыки, маленькие злые глаза
    this.head.position.set(0, 0.0, 0.8);
    const H = this.head;
    H.add(part(G.cone(0.34, 0.62, 10), hide, { rot: [Math.PI / 2 + 0.25, 0, 0], pos: [0, -0.02, 0.12], scale: [1, 1, 0.85], map, outline: 0.02 }));
    H.add(part(G.cyl(0.13, 0.14, 0.08, 12), 0xc08a7a, { pos: [0, -0.1, 0.45], rot: [Math.PI / 2 + 0.25, 0, 0], outline: 0.015 }));
    for (const sd of [-1, 1]) {
      H.add(part(G.sphere(0.028, 6, 4), 0x3a1a14, { pos: [sd * 0.045, -0.095, 0.495], outline: false }));
      H.add(part(G.sphere(0.034, 10, 8), 0xff5a2a, { pos: [sd * 0.155, 0.11, 0.13], emissive: 0xaa1a0a, emissiveIntensity: 0.6, outline: false }));
      H.add(part(G.sphere(0.016, 8, 6), 0x140a06, { pos: [sd * 0.175, 0.112, 0.153], outline: false }));
      // Тяжёлое веко-бровь: злой взгляд исподлобья
      H.add(part(G.capsule(0.022, 0.08), dark, { pos: [sd * 0.155, 0.146, 0.135], rot: [Math.PI / 2 + 0.35, 0, sd * 0.35], map, outline: false }));
      H.add(part(G.cone(0.09, 0.2, 4), hide, { pos: [sd * 0.2, 0.25, -0.12], rot: [-0.5, 0, -sd * 0.6], map, outline: 0.015 }));
      // Клык: загибается вверх и назад
      H.add(part(G.cone(0.045, 0.32, 6), 0xf4ecd8, { pos: [sd * 0.14, -0.1, 0.32], rot: [-0.5, 0, -sd * 0.55], outline: 0.012 }));
    }
    this.mouth.position.set(0, -0.1, 0.5);
    H.add(this.mouth);
    B.add(H);
    this.tail.position.set(0, 0.2, -0.65);
    this.tail.add(part(G.torus(0.06, 0.02, Math.PI * 1.5, 4, 8), dark, { rot: [0, Math.PI / 2, 0], outline: false }));
    B.add(this.tail);
    for (const [x, z, f] of [[-0.24, 0.42, true], [0.24, 0.42, true], [-0.24, -0.42, false], [0.24, -0.42, false]] as const) {
      this.legs.push(leg(B, x, -0.26, z, { upper: f ? 0.27 : 0.28, lower: f ? 0.24 : 0.24, r: 0.1, col: hide, foot: 0x1e1814, front: f, paw: false, map }));
    }
    g.scale.setScalar(1.1);
  }

  private mv = 0;
  private cr = 0;

  update(dt: number, s: CreatureInput) {
    this.t += dt;
    const t = this.t;
    this.mv += ((s.moving ? 1 : 0) - this.mv) * Math.min(1, dt * 9);
    this.cr += ((s.windup ? 1 : 0) - this.cr) * Math.min(1, dt * 14);
    const mv = this.mv;
    const v = s.moving ? Math.max(2, s.v ?? 4) : 3;
    if (mv > 0.02) this.walk += dt * (6.5 + v * 1.7) * Math.min(1, mv * 1.4);
    const w = this.walk;
    // Удар клыками: голова у самой земли → рывок и подсечка снизу вверх
    const a = s.atk;
    const toss = a < 0.5 ? Math.sin(Math.min(1, a / 0.16) * Math.PI * 0.5) * (1 - smooth01((a - 0.16) / 0.34)) : 0;
    const cr = this.cr * (1 - toss);
    // Перед ударом роет землю копытом
    const paw = cr * Math.sin(t * 15);
    for (const l of this.legs) {
      const ph = w + (l.front === l.side > 0 ? 0 : Math.PI);
      const dig = l.front && l.side > 0 ? cr * (0.25 + paw * 0.45) : 0;
      l.hip.rotation.x = l.hip0 - Math.sin(ph) * 0.62 * mv - dig + toss * (l.front ? -0.5 : 0.35);
      l.knee.rotation.x = l.knee0 + Math.max(0, Math.cos(ph)) * 0.8 * mv + Math.abs(dig) * 0.9 + toss * (l.front ? 0.5 : 0);
    }
    this.body.position.y = 0.82 + Math.abs(Math.sin(w)) * 0.05 * mv - cr * 0.08 + toss * 0.07;
    this.body.position.z = toss * 0.42 - cr * 0.12;
    this.body.rotation.x = cr * 0.14 - toss * 0.2 + Math.sin(w * 2) * 0.035 * mv;
    this.body.rotation.z = Math.sin(w) * 0.04 * mv;
    this.head.rotation.x = cr * 0.42 - toss * 0.85 + Math.sin(w * 2 + 0.6) * 0.06 * mv + (Math.sin(t * 1.5) * 0.05 + 0.08) * (1 - mv);
    this.head.rotation.y = Math.sin(t * 0.8) * 0.18 * (1 - mv) * (1 - cr);
    this.head.rotation.z = toss * 0.3;
    this.tail.rotation.z = Math.sin(t * (6 + cr * 14)) * 0.4;
  }

  die(_dt: number, d: number) {
    const lim = smooth01(d / 0.6);
    const kick = Math.sin(d * 15) * 0.3 * Math.max(0, 1 - Math.abs(d - 0.8) / 0.7);
    this.legs.forEach((l, i) => {
      l.hip.rotation.x += ((l.front ? -0.45 : 0.4) + kick * (i % 2 ? 1 : -0.8) - l.hip.rotation.x) * 0.22;
      l.knee.rotation.x += (l.knee0 + (l.front ? 0.5 : 0.25) - l.knee.rotation.x) * 0.2;
    });
    this.body.position.set(0, 0.82 - lim * 0.32, 0);
    this.body.rotation.set(0, 0, 0);
    this.head.rotation.set(-0.4 * Math.sin(Math.min(1, d / 0.3) * Math.PI) + lim * 0.2, lim * 0.2, lim * 0.2);
    this.tail.rotation.z = 0.3 * lim;
  }
}

export function buildWild(kind: string): Creature | null {
  if (kind === 'direwolf') return new DireWolf();
  if (kind === 'boar') return new Boar();
  return null;
}
