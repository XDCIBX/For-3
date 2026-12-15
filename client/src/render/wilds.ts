import * as THREE from 'three';
import { G, part } from './toon';
import { hairTex, hideTex } from './textures';
import { fine } from './details';
import type { Creature, CreatureInput } from './dragons';

/**
 * Звери открытого мира: лютый волк (стая) и вепрь. Четвероногие с той же схемой, что у дракончиков:
 * тело, шея-голова с челюстью, ноги и хвост — кости одного скелета (склейка в mobs.ts).
 */

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  front: boolean;
  side: number;
}

function leg(parent: THREE.Group, x: number, y: number, z: number, upper: number, lower: number, r: number, col: number, hoof: number, front: boolean, map?: THREE.Texture): Leg {
  const hip = new THREE.Group();
  hip.position.set(x, y, z);
  hip.userData.anim = true;
  hip.add(part(G.capsule(r, upper), col, { pos: [0, -upper / 2, 0], scale: [1, 1, 1.25], outline: 0.02, map }));
  const knee = new THREE.Group();
  knee.position.y = -upper;
  knee.userData.anim = true;
  knee.add(part(G.capsule(r * 0.7, lower), col, { pos: [0, -lower / 2, 0], outline: 0.02, map }));
  knee.add(part(G.sphere(r * 0.95, 8, 6), hoof, { pos: [0, -lower - r * 0.4, r * 0.4], scale: [1, 0.6, 1.4], outline: 0.015 }));
  hip.add(knee);
  parent.add(hip);
  return { hip, knee, front, side: Math.sign(x) };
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
    const map = hairTex();
    const g = this.group;
    g.add(this.body);
    this.body.position.y = 0.95;
    for (const o of [this.body, this.head, this.jaw, this.tail]) o.userData.anim = true;
    const B = this.body;
    // Туловище: глубокая грудь, поджарый живот
    B.add(part(G.capsule(0.3, 0.7), fur, { rot: [Math.PI / 2, 0, 0], scale: [0.85, 1, 1], map, outline: 0.03 }));
    B.add(part(G.sphere(0.36, 14, 10), fur, { pos: [0, 0.04, 0.32], scale: [0.85, 0.95, 0.9], map, outline: false }));
    B.add(part(G.sphere(0.25, 12, 8), belly, { pos: [0, -0.16, 0.25], scale: [0.8, 0.6, 1.4], map, outline: false }));
    // Грива на загривке и вдоль хребта
    for (let i = 0; i < 9; i++) {
      const z = 0.55 - i * 0.12;
      const h = 0.3 - i * 0.022;
      B.add(part(G.cone(0.1, h, 5), i < 4 ? dark : fur, { pos: [0, 0.27 - i * 0.012, z], rot: [-0.9 - i * 0.05, 0, 0], map, outline: false }));
    }
    if (fine()) for (const sd of [-1, 1]) for (let i = 0; i < 4; i++) B.add(part(G.cone(0.07, 0.24, 5), fur, { pos: [sd * 0.26, 0.05 - i * 0.04, 0.42 - i * 0.12], rot: [-0.6, 0, sd * 1.9], map, outline: false }));
    // Голова: широкий череп, длинная морда, уши торчком, челюсть с клыками
    this.head.position.set(0, 0.22, 0.72);
    const H = this.head;
    H.add(part(G.sphere(0.22, 14, 10), fur, { scale: [1.05, 0.95, 1.05], map, outline: 0.02 }));
    H.add(part(G.box(0.2, 0.15, 0.34), fur, { pos: [0, -0.04, 0.27], map, outline: 0.02 }));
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
    this.tail.add(part(G.cone(0.13, 0.62, 7), fur, { pos: [0, -0.06, -0.28], rot: [-2.3, 0, 0], map, outline: 0.02 }));
    B.add(this.tail);
    for (const [x, z, f] of [[-0.18, 0.4, true], [0.18, 0.4, true], [-0.17, -0.42, false], [0.17, -0.42, false]] as const) this.legs.push(leg(B, x, -0.1, z, 0.42, 0.4, 0.085, f ? fur : dark, 0x2a2420, f, map));
    g.scale.setScalar(1.12);
  }

  update(dt: number, s: CreatureInput) {
    this.t += dt;
    if (s.moving) this.walk += dt * 13;
    const mv = s.moving ? 1 : 0;
    const w = this.walk;
    for (const l of this.legs) {
      // Галоп: передние и задние пары со сдвигом
      const ph = w + (l.front ? 0 : Math.PI * 0.6) + (l.side > 0 ? 0.35 : 0);
      l.hip.rotation.x = Math.sin(ph) * 0.75 * mv;
      l.knee.rotation.x = (l.front ? -1 : 1) * Math.max(0, Math.sin(ph + 1.2)) * 0.8 * mv;
    }
    const lunge = s.atk < 0.35 ? Math.sin((s.atk / 0.35) * Math.PI) : 0;
    this.body.position.y = 0.95 + Math.abs(Math.sin(w)) * 0.07 * mv - (s.windup ? 0.12 : 0);
    this.body.position.z = lunge * 0.35;
    this.body.rotation.x = Math.sin(w * 2) * 0.05 * mv + (s.windup ? 0.12 : 0) - lunge * 0.15;
    this.head.rotation.x = (s.windup ? 0.25 : 0) - lunge * 0.3 + Math.sin(this.t * 2) * 0.04;
    this.jaw.rotation.x = s.windup ? 0.35 : lunge * 0.7 + (s.moving ? 0.12 : 0.05);
    this.tail.rotation.x = 0.2 * mv + Math.sin(this.t * 2) * 0.1;
    this.tail.rotation.y = Math.sin(this.t * (s.moving ? 9 : 3)) * 0.3;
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
    const map = fine() ? hideTex() : hairTex();
    const g = this.group;
    g.add(this.body);
    this.body.position.y = 0.82;
    for (const o of [this.body, this.head, this.tail]) o.userData.anim = true;
    const B = this.body;
    B.add(part(G.sphere(0.55, 18, 12), hide, { scale: [0.82, 0.78, 1.2], map, outline: 0.03 }));
    B.add(part(G.sphere(0.48, 14, 10), hide, { pos: [0, 0.08, 0.34], scale: [0.88, 0.92, 0.85], map, outline: false }));
    // Щетинистый гребень
    for (let i = 0; i < 11; i++) {
      const z = 0.6 - i * 0.12;
      B.add(part(G.cone(0.07, 0.24 - Math.abs(i - 3) * 0.012, 4), dark, { pos: [0, 0.43 - Math.abs(i - 3) * 0.015, z], rot: [-0.5, 0, 0], map, outline: false }));
    }
    if (fine()) for (let i = 0; i < 10; i++) B.add(part(G.cone(0.05, 0.16, 4), dark, { pos: [Math.cos(i) * 0.4, 0.15 + Math.sin(i * 2.3) * 0.15, 0.3 - (i % 5) * 0.15], rot: [-0.4, 0, -Math.cos(i) * 1.6], outline: false }));
    // Голова клином, рыло-пятачок, клыки, маленькие злые глаза
    this.head.position.set(0, 0.0, 0.8);
    const H = this.head;
    H.add(part(G.cone(0.34, 0.62, 10), hide, { rot: [Math.PI / 2 + 0.25, 0, 0], pos: [0, -0.02, 0.12], scale: [1, 1, 0.85], map, outline: 0.02 }));
    H.add(part(G.cyl(0.13, 0.14, 0.08, 12), 0xc08a7a, { pos: [0, -0.1, 0.45], rot: [Math.PI / 2 + 0.25, 0, 0], outline: 0.015 }));
    for (const sd of [-1, 1]) {
      H.add(part(G.sphere(0.028, 6, 4), 0x3a1a14, { pos: [sd * 0.045, -0.095, 0.495], outline: false }));
      H.add(part(G.sphere(0.035, 8, 6), 0xff4a2a, { pos: [sd * 0.16, 0.12, 0.12], emissive: 0xaa1a0a, emissiveIntensity: 0.6, outline: false }));
      H.add(part(G.cone(0.09, 0.2, 4), hide, { pos: [sd * 0.2, 0.25, -0.12], rot: [-0.5, 0, -sd * 0.6], map, outline: 0.015 }));
      // Клык: загибается вверх и назад
      H.add(part(G.cone(0.045, 0.32, 6), 0xf4ecd8, { pos: [sd * 0.14, -0.1, 0.32], rot: [-0.5, 0, -sd * 0.55], outline: 0.012 }));
    }
    this.mouth.position.set(0, -0.1, 0.5);
    H.add(this.mouth);
    B.add(H);
    this.tail.position.set(0, 0.2, -0.66);
    this.tail.add(part(G.torus(0.06, 0.02, Math.PI * 1.5, 4, 8), dark, { rot: [0, Math.PI / 2, 0], outline: false }));
    B.add(this.tail);
    for (const [x, z, f] of [[-0.24, 0.42, true], [0.24, 0.42, true], [-0.24, -0.42, false], [0.24, -0.42, false]] as const) this.legs.push(leg(B, x, -0.26, z, 0.3, 0.26, 0.1, hide, 0x2a2420, f, map));
    g.scale.setScalar(1.1);
  }

  update(dt: number, s: CreatureInput) {
    this.t += dt;
    if (s.moving) this.walk += dt * 12;
    const mv = s.moving ? 1 : 0;
    const w = this.walk;
    for (const l of this.legs) {
      const ph = w + (l.front === (l.side > 0) ? 0 : Math.PI);
      l.hip.rotation.x = Math.sin(ph) * 0.6 * mv;
      l.knee.rotation.x = (l.front ? -1 : 1) * Math.max(0, Math.sin(ph + 1.1)) * 0.6 * mv;
    }
    // Удар клыками: голова снизу вверх
    const toss = s.atk < 0.4 ? Math.sin((s.atk / 0.4) * Math.PI) : 0;
    this.body.position.y = 0.82 + Math.abs(Math.sin(w)) * 0.05 * mv - (s.windup ? 0.08 : 0);
    this.body.position.z = toss * 0.25;
    this.body.rotation.x = s.windup ? 0.12 : -toss * 0.12;
    this.head.rotation.x = (s.windup ? 0.35 : 0) - toss * 0.7 + Math.sin(this.t * 1.5) * 0.03;
    this.tail.rotation.z = Math.sin(this.t * 6) * 0.4;
  }
}

export function buildWild(kind: string): Creature | null {
  if (kind === 'direwolf') return new DireWolf();
  if (kind === 'boar') return new Boar();
  return null;
}
