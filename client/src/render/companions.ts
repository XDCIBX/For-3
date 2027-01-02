import * as THREE from 'three';
import { G, TIME, blobShadow, glow, part, toon } from './toon';
import { DETAIL, seg } from './detail';
import { bake, releaseBaked } from './bake';
import { limb } from './anatomy';
import { lathe, plate, tube } from './forge';
import { fine } from './details';
import { furRing } from './garments';
import { abyssTex, furTex, glyphTex, leatherTex, metalTex, moonTex, softTex, spellPageTex } from './textures';
import { memo } from './pace';
import { GoldPig } from './goldpig';
import { RoofCat } from './roofcat';
import { Axolotl } from './axolotl';

/**
 * Спутники героев (слот companion, только реликвии): питомцы, духи и ауры. Чисто визуальные — в игре никого не
 * трогают. Модель висит на корне героя, но живёт в координатах мира: пёс бежит следом своими ногами, сокол кружит,
 * книга и помощник догоняют хозяина с запозданием. Перевод в координаты героя — Follower.place().
 */

export interface CompanionInput {
  dt: number;
  /** Скорость хозяина (0…1,2), погиб ли он и сколько секунд прошло с его последнего удара или умения. */
  speed: number;
  dead: boolean;
  cast: number;
}

export interface Companion {
  readonly group: THREE.Group;
  update(root: THREE.Object3D, s: CompanionInput): void;
  /** Поза и ракурс для иконки лавки: поворот модели и охват кадра (центр и полуразмер). */
  readonly icon: { rot: [number, number, number]; c: [number, number, number]; r: number };
  dispose?(): void;
}

// ------------------------------------------------------------------ заготовки

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  return memo(cache, `${DETAIL.level}|${key}`, make);
}

/** Сечение туловища: место вдоль оси z, высота оси, полуширина, полувысота вверх и вниз. */
type Sec = [z: number, y: number, rx: number, up: number, down?: number];

/** Органическое тело по сечениям вдоль z (Катмулл — Ром): туловища, морды, птица. U, V — повтор фактуры. */
function loft(key: string, secs: Sec[], n = 14, steps = 18, U = 2, V = 2): THREE.BufferGeometry {
  return cached(`loft|${key}`, () => {
    const na = seg(n);
    const ns = seg(steps);
    const at = (t: number, k: number) => {
      const x = t * (secs.length - 1);
      const i = Math.min(secs.length - 2, Math.floor(x));
      const f = x - i;
      const v = (j: number) => {
        const q = secs[Math.max(0, Math.min(secs.length - 1, j))];
        return (k === 4 ? (q[4] ?? q[3]) : q[k]) as number;
      };
      const [a, b, c, d] = [v(i - 1), v(i), v(i + 1), v(i + 2)];
      const r = 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
      return k >= 2 ? Math.max(0.0005, r) : r;
    };
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= ns; j++) {
      const t = j / ns;
      for (let i = 0; i <= na; i++) {
        const a = (i / na) * Math.PI * 2 - Math.PI / 2;
        const sn = Math.sin(a);
        pos.push(Math.cos(a) * at(t, 2), at(t, 1) + sn * (sn > 0 ? at(t, 3) : at(t, 4)), at(t, 0));
        uv.push((i / na) * U, t * V);
      }
    }
    for (let j = 0; j < ns; j++)
      for (let i = 0; i < na; i++) {
        const a = j * (na + 1) + i;
        const b = a + na + 1;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // Шов снизу: нормали первого и последнего столбца — общие
    const nr = g.attributes.normal as THREE.BufferAttribute;
    for (let j = 0; j <= ns; j++) {
      const a = j * (na + 1);
      const b = a + na;
      const v = new THREE.Vector3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
      nr.setXYZ(a, v.x, v.y, v.z);
      nr.setXYZ(b, v.x, v.y, v.z);
    }
    return g;
  });
}

const _c = new THREE.Color();
/** Окрас по месту на детали (цвета в вершинах; склейка их переносит). */
function paint(key: string, geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number, out: THREE.Color) => void): THREE.BufferGeometry {
  return cached(`paint|${key}`, () => {
    const g = geo.clone();
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      fn(p.getX(i), p.getY(i), p.getZ(i), _c);
      _c.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
}
type PartOpts = NonNullable<Parameters<typeof part>[2]>;
const painted = (geo: THREE.BufferGeometry, o: PartOpts = {}) => part(geo, 0xffffff, { vertexColors: true, outline: false, ...o });

/** Плавная ступенька от a (0) к b (1); a > b — в обратную сторону. */
export const ss = (a: number, b: number, x: number) => (a <= b ? THREE.MathUtils.smoothstep(x, a, b) : 1 - THREE.MathUtils.smoothstep(x, b, a));
const wob = (x: number, y: number, z: number) => Math.sin(x * 23 + z * 17) * 0.5 + Math.sin(y * 31 - z * 27 + 1.3) * 0.3 + Math.sin(z * 51 + x * 9) * 0.2;
export const bone = (parent: THREE.Object3D, x: number, y: number, z: number) => {
  const g = new THREE.Group();
  g.userData.anim = true;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
export const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Спрайт мягкого свечения. Смешивание обычное: сложение на светлой траве и песке меняет цвет (красный желтеет). */
export function halo(color: number, size: number, opacity: number): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}
export const disposeSprites = (o: THREE.Object3D) =>
  o.traverse((c) => {
    if ((c as THREE.Sprite).isSprite) (c as THREE.Sprite).material.dispose();
  });

/** Положение спутника в координатах сцены и его перевод в координаты героя. */
export class Follower {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  init = false;
  private want = new THREE.Vector3();
  private prev = new THREE.Vector3();

  /** Точка рядом с героем (x — вправо… по его осям) в координатах сцены. */
  static at(root: THREE.Object3D, x: number, y: number, z: number, out: THREE.Vector3) {
    const c = Math.cos(root.rotation.y);
    const s = Math.sin(root.rotation.y);
    const k = root.scale.x || 1;
    return out.set(root.position.x + (x * c + z * s) * k, root.position.y + y * k, root.position.z + (-x * s + z * c) * k);
  }

  /** Далеко отстал (телепорт, смена сцены) или первый кадр — сразу на место. */
  snap(target: THREE.Vector3, yaw: number, max = 7): boolean {
    if (this.init && this.pos.distanceToSquared(target) < max * max) return false;
    this.init = true;
    this.pos.copy(target);
    this.prev.copy(target);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    return true;
  }

  /** Плавно тянется к точке у плеча: чем больше k, тем меньше отстаёт. */
  chase(root: THREE.Object3D, x: number, y: number, z: number, k: number, dt: number) {
    Follower.at(root, x, y, z, this.want);
    this.snap(this.want, root.rotation.y);
    this.pos.lerp(this.want, damp(k, dt));
    if (dt > 0) {
      this.want.copy(this.pos).sub(this.prev).divideScalar(dt);
      this.vel.lerp(this.want, damp(10, dt));
    }
    this.prev.copy(this.pos);
  }

  place(root: THREE.Object3D, g: THREE.Object3D) {
    const k = root.scale.x || 1;
    const dx = (this.pos.x - root.position.x) / k;
    const dz = (this.pos.z - root.position.z) / k;
    const c = Math.cos(root.rotation.y);
    const s = Math.sin(root.rotation.y);
    g.position.set(dx * c - dz * s, (this.pos.y - root.position.y) / k, dx * s + dz * c);
    g.rotation.y = this.yaw - root.rotation.y;
  }
}

/** Питомец, который бежит рядом на своих ногах: где его место, как скоро он идёт и куда смотрит. */
export class Heel {
  readonly f = new Follower();
  going = false;
  sp = 0;
  /** 0 — шаг и рысь, 1 — во весь дух. */
  run = 0;
  /** Сколько секунд стоит без дела. */
  idle = 0;
  side = 1;
  /** От хозяина к питомцу (в координатах сцены). */
  hx = 0;
  hz = 0;
  private want = new THREE.Vector3();

  /** Шаг за хозяином; true — питомец только что возник на своём месте. */
  step(root: THREE.Object3D, s: CompanionInput, gap = 0.62): boolean {
    const { dt } = s;
    const f = this.f;
    // Место у ноги; если хозяин развернулся — питомец остаётся с той стороны, где стоит
    if (!this.going && f.init) {
      const c = Math.cos(root.rotation.y);
      const sn = Math.sin(root.rotation.y);
      const lx = (f.pos.x - root.position.x) * c - (f.pos.z - root.position.z) * sn;
      if (Math.abs(lx) > 0.3) this.side = Math.sign(lx);
    }
    Follower.at(root, (gap + 0.3) * this.side, 0, s.speed > 0.1 ? -0.35 : 0.12, this.want);
    const fresh = f.snap(this.want, root.rotation.y + 0.25 * -this.side);
    if (fresh) {
      this.going = false;
      this.sp = 0;
      this.idle = 3;
    }
    const dx = this.want.x - f.pos.x;
    const dz = this.want.z - f.pos.z;
    const d = Math.hypot(dx, dz);
    if (s.dead) this.going = false;
    else if (this.going) this.going = d > 0.12;
    else this.going = d > (s.speed > 0.1 ? 0.35 : 0.8);
    const goal = this.going ? THREE.MathUtils.clamp(d * 5.5, 0.7, 9.5) : 0;
    this.sp += (goal - this.sp) * damp(goal > this.sp ? 9 : 14, dt);
    if (this.sp < 0.02 && !this.going) this.sp = 0;
    if (d > 1e-3 && this.sp > 0) {
      const m = Math.min(d, this.sp * dt);
      f.pos.x += (dx / d) * m;
      f.pos.z += (dz / d) * m;
    }
    f.pos.y = root.position.y;
    // Не проходит сквозь хозяина
    const hx = f.pos.x - root.position.x;
    const hz = f.pos.z - root.position.z;
    const hd = Math.hypot(hx, hz);
    if (hd < gap && hd > 1e-3) {
      f.pos.x += (hx / hd) * (gap - hd) * damp(12, dt);
      f.pos.z += (hz / hd) * (gap - hd) * damp(12, dt);
    }
    this.hx = hx;
    this.hz = hz;
    if (this.going && d > 0.15) f.yaw += wrap(Math.atan2(dx, dz) - f.yaw) * damp(11, dt);
    else if (Math.abs(wrap(root.rotation.y - f.yaw)) > 0.9 && !s.dead) f.yaw += wrap(root.rotation.y - f.yaw) * damp(3, dt);
    this.run += (ss(1.6, 3.6, this.sp) - this.run) * damp(8, dt);
    this.idle = this.going || this.sp > 0.1 ? 0 : this.idle + dt;
    return fresh;
  }
}

// ------------------------------------------------------------------ пёс воина

interface DogLeg {
  hip: THREE.Group;
  knee: THREE.Group;
  /** Плюсна задней ноги (у передней — null). */
  hock: THREE.Group | null;
  paw: THREE.Group;
  front: boolean;
  side: number;
  y: number;
  z: number;
}
/** Пёс вырезан в своих мерках и чуть увеличен — иначе теряется под игровой камерой. */
const DOG_K = 1.18;
const DOG = { fu: 0.165, fl: 0.15, ru: 0.15, rl: 0.14, rh: 0.095, sole: 0.028 };
const FURC = { coat: new THREE.Color(0xa86f3c), dark: new THREE.Color(0x4c3020), cream: new THREE.Color(0xf0dfc0) };

/** Щенок-страж: крепкий рыжий пёс с чёрным чепраком, в стальном ошейнике и красной попоне с крестом. */
class Hound implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.12, 0.62, 0] as [number, number, number], c: [0, 0.42, 0.04] as [number, number, number], r: 0.55 };
  private h = new Heel();
  private rig = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private ears: THREE.Group[] = [];
  private tail: THREE.Group[] = [];
  private legs: DogLeg[] = [];
  private phase = 0;
  private sit = 0;
  private lie = 0;
  private t = Math.random() * 10;
  private look = 0;
  private lookT = 2;
  private lookY = 0;
  private barkT = 9;
  private lastCast = 9;

  constructor() {
    const map = fine() ? furTex() : undefined;
    const g = this.group;
    g.add(blobShadow(0.8), this.rig);
    const B = this.body;
    B.userData.anim = true;
    this.rig.add(B);
    this.rig.scale.setScalar(DOG_K);
    // Туловище: глубокая грудь, подтянутый живот, круп. Чепрак тёмный, живот и грудка светлые
    const coat = (x: number, y: number, z: number, o: THREE.Color) => {
      const n = wob(x, y, z);
      o.copy(FURC.coat);
      o.lerp(FURC.dark, ss(0.035, 0.085, y + n * 0.022 - Math.abs(z) * 0.06) * 0.9);
      o.lerp(FURC.cream, ss(-0.05, -0.1, y + n * 0.02 + ss(0.18, 0.3, z) * -0.09));
    };
    const secs: Sec[] = [[-0.29, 0.03, 0.005, 0.005], [-0.265, 0.03, 0.07, 0.065], [-0.17, 0.01, 0.118, 0.105, 0.11], [-0.03, 0.0, 0.108, 0.1, 0.085], [0.11, 0.0, 0.132, 0.12, 0.135], [0.22, 0.03, 0.118, 0.115, 0.13], [0.3, 0.07, 0.07, 0.08, 0.08], [0.335, 0.09, 0.005, 0.005]];
    B.add(painted(paint('dogBody', loft('dogBody', secs, 16, 22, 3, 3), coat), { map }));
    // Шея с густым воротником шерсти
    B.add(painted(paint('dogNeck', limb(0.09, 0.118, 0.17, 0.05, 14), (x, y, z, o) => {
      o.copy(FURC.coat).lerp(FURC.cream, ss(0.02, 0.07, z + wob(x, y, z) * 0.02)).lerp(FURC.dark, ss(0.03, 0.08, -z));
    }), { pos: [0, 0.21, 0.315], rot: [0.62, 0, 0], map }));
    if (fine()) {
      B.add(part(furRing('dogRuff', 0.098, 15, 0.12, 0.05, { flare: 0.35, curl: 0.1, seed: 3 }), 0xa86f3c, { pos: [0, 0.165, 0.275], rot: [0.62, 0, 0], map, outline: false }));
      B.add(part(furRing('dogBib', 0.075, 6, 0.13, 0.05, { flare: 0.2, seed: 8, arc0: -Math.PI * 0.3, arcLen: Math.PI * 0.6 }), 0xf0dfc0, { pos: [0, 0.06, 0.24], rot: [0.25, 0, 0], map, outline: false }));
    }
    this.buildHead(map);
    this.buildCape();
    // Хвост колечком: три кости, шкура гнётся вдоль них целиком
    let p: THREE.Object3D = B;
    for (let i = 0; i < 4; i++) {
      const b = bone(p, 0, i ? 0.085 : 0.05, i ? 0 : -0.24);
      this.tail.push(b);
      p = b;
    }
    const tl = painted(paint('dogTail', limb(0.006, 0.036, 0.36, 0.5, 10), (x, y, z, o) => o.copy(FURC.coat).lerp(FURC.dark, ss(0.02, -0.02, z) * 0.7).lerp(FURC.cream, ss(-0.13, -0.07, y + wob(x, y, z) * 0.02))), { pos: [0, 0.35, 0], map });
    tl.userData.chain = [...this.tail];
    this.tail[0].add(tl);
    for (const [x, front] of [[-0.082, true], [0.082, true], [-0.08, false], [0.08, false]] as const) this.legs.push(this.buildLeg(x, front, map));
    bake(this.rig);
    this.pose();
  }

  private buildHead(map?: THREE.Texture) {
    const H = this.head;
    H.userData.anim = true;
    H.position.set(0, 0.255, 0.35);
    this.body.add(H);
    // Череп и морда одной лепкой: выпуклый лоб, «стоп», короткая широкая морда; белая проточина и чёрная маска
    const secs: Sec[] = [[-0.115, 0.02, 0.005, 0.005], [-0.095, 0.02, 0.07, 0.068], [-0.02, 0.03, 0.115, 0.098, 0.09], [0.055, 0.02, 0.108, 0.088, 0.085], [0.1, -0.008, 0.078, 0.052, 0.062], [0.155, -0.024, 0.06, 0.04, 0.045], [0.2, -0.026, 0.048, 0.036, 0.034], [0.218, -0.026, 0.005, 0.005]];
    H.add(painted(paint('dogHead', loft('dogHead', secs, 18, 22, 2, 2), (x, y, z, o) => {
      const n = wob(x, y, z) * 0.012;
      o.copy(FURC.coat).lerp(FURC.dark, ss(0.055, 0.1, y + n + Math.abs(x) * 0.2) * 0.75);
      o.lerp(FURC.cream, Math.max(ss(0.085, 0.13, z + n - y * 0.3), ss(0.02, 0.008, Math.abs(x) + n) * ss(0.0, 0.05, z), ss(-0.02, -0.05, y + n)));
    }), { map }));
    H.add(part(G.sphere(0.024, 12, 8), 0x15100e, { pos: [0, -0.002, 0.212], scale: [1.25, 0.85, 0.8], rough: 0.25, outline: false }));
    if (fine()) for (const s of [-1, 1]) H.add(part(G.sphere(0.006, 6, 4), 0x000000, { pos: [s * 0.013, -0.006, 0.228], outline: false }));
    for (const s of [-1, 1]) {
      // Глаза с бликом, рыжие «брови», брыли
      H.add(part(G.sphere(0.022, 12, 8), 0x2a1810, { pos: [s * 0.05, 0.034, 0.088], rough: 0.08, outline: false }));
      const sp = new THREE.Mesh(G.sphere(0.0065, 6, 4), toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.9 }));
      sp.position.set(s * 0.046, 0.043, 0.1085);
      H.add(sp);
      H.add(part(G.sphere(0.02, 8, 6), 0xc98a50, { pos: [s * 0.046, 0.072, 0.082], scale: [1.2, 0.6, 0.8], map, outline: false }));
      H.add(part(G.sphere(0.034, 10, 8), 0xf0dfc0, { pos: [s * 0.027, -0.045, 0.165], scale: [0.85, 0.75, 1.15], map, outline: false }));
      // Висячие уши на своих костях
      const e = bone(H, s * 0.088, 0.085, -0.012);
      e.add(painted(paint('dogEar', loft('dogEar', [[0, 0, 0.012, 0.03], [0.03, -0.004, 0.016, 0.045], [0.08, -0.012, 0.015, 0.05], [0.125, -0.018, 0.011, 0.036], [0.15, -0.02, 0.003, 0.006]], 10, 10), (x, y, z, o) => o.copy(FURC.dark).lerp(FURC.coat, ss(0.07, 0.0, z) * 0.6)), { rot: [Math.PI / 2, 0, s * -0.25], map }));
      this.ears.push(e);
    }
    const J = this.jaw;
    J.userData.anim = true;
    J.position.set(0, -0.05, 0.08);
    J.add(part(loft('dogJaw', [[0, 0, 0.04, 0.016, 0.02], [0.05, -0.002, 0.036, 0.013, 0.018], [0.1, 0, 0.024, 0.01, 0.014], [0.117, 0, 0.004, 0.003]], 10, 8), 0xe6d2b0, { map, outline: false }));
    J.add(part(G.sphere(0.022, 10, 6), 0xe0707a, { pos: [0, 0.012, 0.075], scale: [0.95, 0.28, 2.1], rough: 0.35, outline: false }));
    H.add(J);
  }

  /** Попона с золотой каймой и крестом-паттэ на боках; стальной ошейник с шипами и жетоном. */
  private buildCape() {
    const B = this.body;
    const cape = cached('dogCape', () => {
      const nu = seg(16);
      const nv = seg(8);
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      const red = new THREE.Color(0xa82620);
      const gold = new THREE.Color(0xe0b04a);
      for (let j = 0; j <= nv; j++) {
        const v = j / nv;
        const z = THREE.MathUtils.lerp(-0.165, 0.165, v);
        const wd = 0.118 + 0.022 * Math.sin(v * Math.PI) + v * 0.012;
        for (let i = 0; i <= nu; i++) {
          const u = (i / nu) * 2 - 1;
          const a = u * 1.95;
          const drape = Math.max(0, Math.abs(a) - 1.35);
          const x = Math.sin(Math.min(1.45, Math.abs(a))) * Math.sign(a) * (wd + drape * 0.05 + Math.sin(v * 17) * 0.006 * drape);
          const y = 0.004 + Math.cos(Math.min(1.45, Math.abs(a))) * 0.122 - drape * 0.15;
          pos.push(x, y, z);
          const edge = Math.min(v, 1 - v) < 0.085 || Math.abs(u) > 0.92;
          const c = edge ? gold : red;
          col.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const a = j * (nu + 1) + i;
          const b = a + nu + 1;
          idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    });
    B.add(painted(cape, { side: THREE.DoubleSide, rough: 0.85 }));
    const cross = plate('dogCross', [[-0.006, 0.007], [-0.018, 0.04], [0.018, 0.04], [0.006, 0.007], [0.04, 0.018], [0.04, -0.018], [0.006, -0.007], [0.018, -0.04], [-0.018, -0.04], [-0.006, -0.007], [-0.04, -0.018], [-0.04, 0.018]], 0.006, 0.0015);
    // Ткань книзу расходится — крест наклонён вместе с ней, иначе верх висит, а низ тонет
    for (const s of [-1, 1]) {
      const c = new THREE.Group();
      c.position.set(s * 0.151, 0.012, 0);
      c.rotation.z = s * 0.3;
      c.add(part(cross, 0xf4efe2, { rot: [0, (s * Math.PI) / 2, 0], scale: 1.05, outline: false }));
      B.add(c);
    }
    // Подпруга
    B.add(part(G.torus(0.112, 0.009, Math.PI * 2, 6, 20), 0x5a3420, { pos: [0, -0.01, 0.05], scale: [1.09, 1.08, 1], outline: false }));
    const C = new THREE.Group();
    C.position.set(0, 0.148, 0.27);
    C.rotation.x = 0.62 + Math.PI / 2;
    B.add(C);
    C.add(part(G.torus(0.098, 0.0125, Math.PI * 2, 8, 26), 0xc7ced6, { scale: [1, 1, 2.1], map: metalTex(), outline: false }));
    const n = fine() ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.35;
      C.add(part(G.cone(0.012, 0.034, 6), 0xd6dde3, { pos: [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0], rot: [0, 0, a - Math.PI / 2], outline: false }));
    }
    B.add(part(G.cyl(0.024, 0.024, 0.008, 14), 0xffc93c, { pos: [0, 0.052, 0.362], rot: [1.45, 0, 0], outline: false }));
    B.add(part(G.sphere(0.012, 8, 6), 0xc01820, { pos: [0, 0.052, 0.368], rough: 0.1, outline: false }));
  }

  private buildLeg(x: number, front: boolean, map?: THREE.Texture): DogLeg {
    const y = front ? -0.025 : -0.005;
    const z = front ? 0.185 : -0.195;
    const u = front ? DOG.fu : DOG.ru;
    const l = front ? DOG.fl : DOG.rl;
    const hip = bone(this.body, x, y, z);
    hip.add(part(G.sphere(front ? 0.06 : 0.072, 12, 8), 0xa86f3c, { pos: [x * 0.12, -0.035, front ? 0 : 0.012], scale: [0.72, 1.35, 1.1], map, outline: false }));
    const sock = (k0: number, k1: number) => (px: number, py: number, pz: number, o: THREE.Color) => o.copy(FURC.coat).lerp(FURC.cream, ss(k0, k1, py + wob(px, py, pz) * 0.018));
    hip.add(painted(paint(`dogUp${+front}`, limb(front ? 0.046 : 0.056, 0.033, u, 0.1, 10), front ? sock(-0.1, -0.16) : sock(-9, -10)), { map }));
    const knee = bone(hip, 0, -u, 0);
    knee.add(painted(paint(`dogLo${+front}`, limb(0.0405, front ? 0.028 : 0.025, l, 0.0, 10), front ? sock(9, 8) : sock(-0.07, -0.13)), { map }));
    let hock: THREE.Group | null = null;
    let end = knee;
    let len = l;
    if (!front) {
      hock = bone(knee, 0, -l, 0);
      hock.add(part(limb(0.029, 0.026, DOG.rh, 0, 10), 0xf0dfc0, { map, outline: false }));
      end = hock;
      len = DOG.rh;
    }
    const paw = bone(end, 0, -len, 0);
    paw.add(part(G.sphere(0.036, 12, 8), 0xf0dfc0, { pos: [0, -0.004, 0.018], scale: [1, 0.66, 1.3], map, outline: false }));
    for (const k of [-1, 0, 1]) {
      paw.add(part(G.sphere(0.0145, 8, 6), 0xf0dfc0, { pos: [k * 0.019, -0.01, 0.054 - Math.abs(k) * 0.007], outline: false }));
      if (fine()) paw.add(part(G.cone(0.0045, 0.016, 5), 0x2a2018, { pos: [k * 0.02, -0.012, 0.071 - Math.abs(k) * 0.007], rot: [Math.PI / 2 + 0.3, 0, 0], outline: false }));
    }
    return { hip, knee, hock, paw, front, side: Math.sign(x), y, z };
  }

  /** Постановка: высота и наклон тела, ступни — по земле обратной кинематикой, поэтому лапы не скользят. */
  private pose() {
    const { sit, lie } = this;
    const { run, sp, idle } = this.h;
    const mv = Math.min(1, sp / 0.6);
    const gal = run * mv;
    const ph = this.phase;
    const B = this.body;
    const breath = Math.sin(this.t * (2.4 + run * 6)) * 0.004;
    const stand = 0.375 + breath + Math.sin(ph * Math.PI * 4) * 0.012 * mv * (1 - gal) + Math.sin(ph * Math.PI * 2 + 0.6) * 0.035 * gal;
    B.position.y = THREE.MathUtils.lerp(THREE.MathUtils.lerp(stand, 0.258 + breath, sit), 0.135 + breath * 0.6, lie);
    B.position.z = -0.03 * sit;
    const pitch = THREE.MathUtils.lerp(Math.sin(ph * Math.PI * 2 - 0.7) * 0.16 * gal - (this.barkT < 0.9 ? 0.1 : 0) * (1 - sit), -0.62, sit) * (1 - lie);
    B.rotation.x = pitch;
    B.rotation.z = Math.sin(ph * Math.PI * 2) * 0.04 * mv * (1 - gal);
    const S = THREE.MathUtils.lerp(0.24, 0.4, gal);
    const duty = THREE.MathUtils.lerp(0.55, 0.36, gal);
    const cy = Math.cos(pitch);
    const sy = Math.sin(pitch);
    for (const L of this.legs) {
      // Рысь — диагональные пары; галоп — задние вместе, затем передние
      const trot = L.front === L.side > 0 ? 0 : 0.5;
      const gl = (L.front ? 0.5 : 0) + (L.side > 0 ? 0.1 : 0);
      const p = (((ph + THREE.MathUtils.lerp(trot, gl, gal)) % 1) + 1) % 1;
      let fz = L.z + (L.front ? 0.015 : -0.035);
      let fy = 0;
      let toe = 0;
      if (mv > 0.01) {
        if (p < duty) fz += S * (0.5 - p / duty) * mv;
        else {
          const q = (p - duty) / (1 - duty);
          fz += S * (-0.5 + q) * mv;
          fy = Math.sin(q * Math.PI) * THREE.MathUtils.lerp(0.06, 0.11, gal) * mv;
          toe = Math.sin(q * Math.PI) * 0.9 * mv;
        }
      }
      let hockA = THREE.MathUtils.lerp(0.12, 0.45, gal * (p > duty ? 1 : 0.3));
      // Сидит: круп на земле, задние лапы вперёд, передние столбиком; лежит — лапы вытянуты
      fz = THREE.MathUtils.lerp(fz, L.front ? 0.175 : -0.03, sit);
      fz = THREE.MathUtils.lerp(fz, L.front ? 0.43 : -0.04, lie);
      hockA = THREE.MathUtils.lerp(hockA, -1.4, Math.max(sit, lie));
      const hy = B.position.y + L.y * cy - L.z * sy;
      const hz = B.position.z + L.y * sy + L.z * cy;
      let ty = DOG.sole + fy;
      let tz = fz;
      if (!L.front) {
        ty += Math.cos(hockA) * DOG.rh;
        tz += Math.sin(hockA) * DOG.rh;
      }
      const u = L.front ? DOG.fu : DOG.ru;
      const l = L.front ? DOG.fl : DOG.rl;
      const dy = ty - hy;
      const dz = tz - hz;
      const D = THREE.MathUtils.clamp(Math.hypot(dy, dz), Math.abs(u - l) + 0.01, u + l - 0.002);
      const a0 = Math.atan2(-dz, -dy);
      const a1 = Math.acos(THREE.MathUtils.clamp((u * u + D * D - l * l) / (2 * u * D), -1, 1));
      const k = Math.PI - Math.acos(THREE.MathUtils.clamp((u * u + l * l - D * D) / (2 * u * l), -1, 1));
      const sg = L.front ? 1 : -1;
      const th = a0 + sg * a1;
      const kn = -sg * k;
      L.hip.rotation.x = th - pitch;
      L.knee.rotation.x = kn;
      const abs = th + kn;
      if (L.hock) {
        L.hock.rotation.x = hockA - abs;
        L.paw.rotation.x = -hockA + toe;
      } else L.paw.rotation.x = -abs + toe;
      L.hip.rotation.z = L.front ? 0 : L.side * 0.35 * Math.max(sit, lie);
    }
    // Голова держится ровно при любом наклоне тела, смотрит на хозяина; лёжа — на лапах
    const H = this.head;
    const bark = this.barkT < 0.9 ? Math.max(0, Math.sin(this.barkT * 14)) : 0;
    H.rotation.x = -pitch * 0.9 - 0.12 * (1 - gal) * (1 - lie) + gal * (0.1 - Math.sin(ph * Math.PI * 2 - 0.7) * 0.1) - bark * 0.3 + lie * 0.2 + Math.sin(this.t * 0.9) * 0.03;
    H.rotation.y = this.look * (1 - gal * 0.7) * (1 - lie * 0.6);
    H.rotation.z = sit * Math.sin(this.t * 0.45) ** 5 * 0.35 * (1 - lie);
    H.position.y = 0.255 - lie * 0.16 + Math.sin(ph * Math.PI * 4) * 0.006 * mv;
    H.position.z = 0.35 + lie * 0.03;
    const pant = idle < 6 || gal > 0.3 ? 0.16 + Math.sin(this.t * 15) * 0.05 : 0.02;
    this.jaw.rotation.x = Math.max(bark * 0.55, pant * (1 - lie));
    this.ears.forEach((e, i) => {
      const s = i ? 1 : -1;
      const tw = Math.max(0, Math.sin(this.t * 0.7 + i * 2.1)) ** 24 * 0.4;
      e.rotation.z = s * (0.12 + gal * (0.55 + Math.sin(ph * Math.PI * 2 + 1.4) * 0.45) + tw + bark * 0.4);
      e.rotation.x = -gal * 0.35;
    });
    // Хвост виляет тем быстрее, чем веселее; на галопе вытянут назад
    const wag = Math.sin(this.t * (sit > 0.5 ? 9 : 12)) * (0.42 - gal * 0.25) * (1 - lie * 0.85);
    this.tail.forEach((b, i) => {
      b.rotation.x = [-0.75, 0.45, 0.65, 0.7][i] * (1 - gal * 0.55) * (1 - lie * 0.5) + (i ? 0 : -gal * 0.5 - lie * 0.9 - sit * 0.35);
      b.rotation.z = wag * (0.7 + i * 0.3);
    });
  }

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    this.t += dt;
    this.barkT += dt;
    const { h } = this;
    const { f } = h;
    if (h.step(root, s)) this.sit = 1;
    this.phase = (this.phase + (h.sp * dt) / DOG_K / THREE.MathUtils.lerp(0.24 / 0.55, 0.4 / 0.36, h.run)) % 1;
    // Хозяин бьёт — пёс вскакивает и лает
    if (s.cast < this.lastCast && !s.dead && this.barkT > 1.6) this.barkT = 0;
    this.lastCast = s.cast;
    if (s.cast < 2.5) h.idle = Math.min(h.idle, 1);
    this.sit += ((h.idle > 2.2 && !s.dead ? 1 : 0) - this.sit) * damp(6, dt);
    this.lie += ((s.dead ? 1 : 0) - this.lie) * damp(5, dt);
    // Взгляд: чаще на хозяина, иногда по сторонам
    this.lookT -= dt;
    if (this.lookT < 0) {
      this.lookT = 1.2 + Math.random() * 2.5;
      this.lookY = Math.random() < 0.55 ? NaN : (Math.random() - 0.5) * 1.3;
    }
    const at = Number.isNaN(this.lookY) || s.dead ? THREE.MathUtils.clamp(wrap(Math.atan2(-h.hx, -h.hz) - f.yaw), -1, 1) : this.lookY;
    this.look += (at - this.look) * damp(5, dt);
    this.pose();
    f.place(root, this.group);
  }
}

// ------------------------------------------------------------------ живая книга мага

/** Изогнутая стопка страниц (или один лист): x от корешка наружу, z — вдоль корешка, лицом вверх. */
function pageGeo(key: string, w: number, h: number, thick: number, bulge: number): THREE.BufferGeometry {
  return cached(`page|${key}`, () => {
    const n = seg(10);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const top = (u: number) => thick * (1 - u * 0.25) + bulge * Math.sin(Math.min(1, u * 1.35) * Math.PI) * (1 - u * 0.4);
    const quad = (a: number[], b: number[], c: number[], d: number[], uvs: number[]) => {
      const i = pos.length / 3;
      pos.push(...a, ...b, ...c, ...d);
      uv.push(...uvs);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    const E = 0.02;
    for (let i = 0; i < n; i++) {
      const [u0, u1] = [i / n, (i + 1) / n];
      const [x0, x1] = [u0 * w, u1 * w];
      const [y0, y1] = [top(u0), top(u1)];
      // z+ — низ страницы (к читателю)
      quad([x0, y0, h / 2], [x1, y1, h / 2], [x1, y1, -h / 2], [x0, y0, -h / 2], [u0, 0, u1, 0, u1, 1, u0, 1]);
      if (thick > 0.004) {
        quad([x0, 0, h / 2], [x1, 0, h / 2], [x1, y1, h / 2], [x0, y0, h / 2], [E, E, E, E, E, E, E, E]);
        quad([x1, 0, -h / 2], [x0, 0, -h / 2], [x0, y0, -h / 2], [x1, y1, -h / 2], [E, E, E, E, E, E, E, E]);
      } else quad([x0, y0 - 0.001, -h / 2], [x1, y1 - 0.001, -h / 2], [x1, y1 - 0.001, h / 2], [x0, y0 - 0.001, h / 2], [u0, 1, u1, 1, u1, 0, u0, 0]);
    }
    if (thick > 0.004) quad([w, 0, h / 2], [w, 0, -h / 2], [w, top(1), -h / 2], [w, top(1), h / 2], [E, E, E, E, E, E, E, E]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Ожившая книга заклинаний: парит у плеча, сама листает страницы, машет обложками на лету, из текста всплывают руны. */
class LivingBook implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.62, 0.35, 0] as [number, number, number], c: [0, 0.03, 0.02] as [number, number, number], r: 0.38 };
  private f = new Follower();
  private rig = new THREE.Group();
  private covers: THREE.Group[] = [];
  private sheets: THREE.Group[] = [];
  private ribbon: THREE.Group[] = [];
  private runes: { s: THREE.Sprite; p: number; a: number }[] = [];
  private light: THREE.Sprite;
  private t = Math.random() * 10;
  private flip = 0;
  private closed = 0;
  private fly = 0;
  private blaze = 0;

  constructor() {
    const g = this.group;
    this.rig.userData.anim = true;
    const holder = new THREE.Group();
    holder.add(this.rig);
    g.add(holder);
    const page = spellPageTex();
    const lea = fine() ? leatherTex() : undefined;
    for (const s of [-1, 1]) {
      // Обложка: тиснёная кожа, золотые уголки и рамка, застёжка
      const c = bone(this.rig, s * 0.022, 0, 0);
      const m = new THREE.Group();
      if (s < 0) m.rotation.y = Math.PI;
      c.add(m);
      m.add(part(plate('bookCover', [[-0.004, -0.185], [0.25, -0.185], [0.262, -0.173], [0.262, 0.173], [0.25, 0.185], [-0.004, 0.185]], 0.02, 0.005), 0x5a2a8a, { pos: [0, -0.012, 0], rot: [-Math.PI / 2, 0, 0], map: lea, rough: 0.6, outline: false }));
      for (const z of [-1, 1]) {
        m.add(part(plate('bookCorner', [[0, 0], [0.062, 0], [0.062, 0.062], [0.045, 0.05], [0.03, 0.03], [0.012, 0.045]], 0.03, 0.004), 0xffc93c, { pos: [0.208, -0.012, z * 0.128], rot: [z > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0], outline: false }));
      }
      if (fine()) for (const z of [-0.16, 0.16]) m.add(part(G.box(0.15, 0.006, 0.008), 0xe7b84a, { pos: [0.12, -0.0245, z], outline: false }));
      m.add(part(pageGeo('block', 0.236, 0.335, 0.034, 0.026), 0xf6ead0, { pos: [0.004, -0.001, 0], map: page, rough: 0.9, outline: false }));
      this.covers.push(c);
    }
    // Корешок с бинтами и самоцветом
    this.rig.add(part(G.cyl(0.032, 0.032, 0.37, 12), 0x4a2070, { pos: [0, -0.014, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.62], map: lea, outline: false }));
    for (const z of [-0.12, -0.04, 0.04, 0.12]) this.rig.add(part(G.torus(0.033, 0.006, Math.PI * 2, 6, 14), 0xffc93c, { pos: [0, -0.014, z], scale: [1, 0.66, 1], outline: false }));
    // Летящие листы
    for (let i = 0; i < 3; i++) {
      const b = bone(this.rig, 0, 0.034, 0);
      b.add(part(pageGeo('sheet', 0.224, 0.322, 0.0, 0.03), 0xfff4dc, { map: page, rough: 0.9, side: THREE.FrontSide, outline: false }));
      this.sheets.push(b);
    }
    // Закладка-лента
    let p: THREE.Object3D = this.rig;
    for (let i = 0; i < 3; i++) {
      const b = bone(p, i ? 0 : 0.03, i ? 0 : 0.03, i ? 0.075 : 0.165);
      b.add(part(G.box(0.03, 0.004, 0.08), 0xc02838, { pos: [0, 0, 0.038], rough: 0.7, outline: false }));
      this.ribbon.push(b);
      p = b;
    }
    bake(holder);
    this.light = halo(0x8a40ff, 0.75, 0.4);
    this.light.position.y = 0.14;
    g.add(this.light);
    const n = [0, 3, 6, 8][DETAIL.level];
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glyphTex(i % 6), color: i % 3 ? 0x9a4cff : 0xffb52a, transparent: true, depthWrite: false, toneMapped: false }));
      s.scale.setScalar(0.12);
      g.add(s);
      this.runes.push({ s, p: i / n, a: i * 2.4 });
    }
  }

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    this.t += dt;
    const t = this.t;
    const f = this.f;
    this.closed += ((s.dead ? 1 : 0) - this.closed) * damp(4, dt);
    this.fly += (Math.min(1, s.speed * 1.4) - this.fly) * damp(5, dt);
    this.blaze += ((s.cast < 0.7 && !s.dead ? 1 : 0) - this.blaze) * damp(9, dt);
    const { closed, fly, blaze } = this;
    f.chase(root, 0.86, THREE.MathUtils.lerp(1.42 + Math.sin(t * 1.7) * 0.06 + blaze * 0.15, 0.06, closed), -0.12 - fly * 0.25, 6.5, dt);
    f.yaw += wrap(root.rotation.y - 0.25 - f.yaw) * damp(6, dt);
    f.place(root, this.group);
    const flap = Math.sin(t * 13) * fly;
    this.rig.rotation.x = 0.3 + Math.sin(t * 1.3) * 0.05 + fly * 0.35 - closed * 0.3;
    this.rig.rotation.z = Math.sin(t * 0.9) * 0.07 * (1 - closed) - closed * 1.45;
    this.rig.position.y = flap * -0.05;
    const open = THREE.MathUtils.lerp(0.13 + flap * 0.55 + fly * 0.2 + Math.sin(t * 1.7) * 0.03, Math.PI / 2 - 0.02, closed);
    this.covers[0].rotation.z = -open;
    this.covers[1].rotation.z = open;
    // Листает: страница встаёт и ложится на другую сторону; во время заклинания — веером
    this.flip += dt * (0.32 + blaze * 2.6 + fly * 0.5) * (1 - closed);
    this.sheets.forEach((b, i) => {
      const k = (((this.flip + i / 3) % 1) + 1) % 1;
      const e = ss(0.05, 0.62, k);
      b.rotation.z = THREE.MathUtils.lerp(open + 0.02, Math.PI - open - 0.02, e);
      b.scale.x = closed > 0.6 ? 0.001 : 1;
    });
    this.ribbon.forEach((b, i) => {
      b.rotation.x = (i ? 0.25 : 0.7) - fly * 0.3 + Math.sin(t * (2.2 + fly * 7) - i * 0.9) * (0.12 + fly * 0.2);
      b.rotation.y = Math.sin(t * 1.4 - i) * 0.12;
    });
    this.light.material.opacity = (0.3 + Math.sin(t * 3) * 0.05 + blaze * 0.2) * (1 - closed);
    this.light.scale.setScalar(0.75 + blaze * 0.5);
    for (const r of this.runes) {
      r.p += dt * (0.24 + blaze * 0.9);
      if (r.p > 1) {
        r.p -= 1;
        r.a = Math.random() * 6.28;
      }
      const k = r.p;
      const rad = 0.05 + k * 0.17;
      r.s.position.set(Math.cos(r.a + k * 2.5) * rad, 0.08 + k * 0.62, Math.sin(r.a + k * 2.5) * rad);
      r.s.scale.setScalar(0.09 + 0.06 * Math.sin(k * Math.PI) + blaze * 0.03);
      r.s.material.opacity = Math.sin(k * Math.PI) * 0.95 * (1 - closed);
    }
  }

  dispose() {
    disposeSprites(this.group);
  }
}

// ------------------------------------------------------------------ сокол лучника

/** Перо в плоскости XZ, от опоры назад (−z); цвет — от основания к кончику, тёмные поперечные полосы. */
function quill(key: string, len: number, w: number, base: number, tip: number, bars = 3): THREE.BufferGeometry {
  return cached(`quill|${key}`, () => {
    const n = seg(6);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const a = new THREE.Color(base);
    const b = new THREE.Color(tip);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const half = w * 0.5 * Math.min(1, 0.55 + t * 1.4) * Math.sqrt(Math.max(0.0001, 1 - Math.pow(t, 6)));
      for (const u of [-1, 0, 1]) {
        pos.push(u * half, 0.008 * (1 - u * u) - t * t * len * 0.1, -t * len);
        _c.copy(a).lerp(b, ss(0.35, 1, t));
        _c.multiplyScalar(1 - 0.32 * Math.max(0, Math.sin(t * bars * Math.PI * 2)) * (1 - ss(0.75, 1, t)));
        if (u === 0) _c.multiplyScalar(1.18);
        col.push(_c.r, _c.g, _c.b);
      }
    }
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 2; j++) {
        const q = i * 3 + j;
        idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** Сокол Алого Заката: кружит над лучником на широких крыльях, в беге летит за плечом, при выстреле пикирует вперёд. */
class Falcon implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.75, 0.55, 0.12] as [number, number, number], c: [0, 0.02, -0.03] as [number, number, number], r: 0.55 };
  private f = new Follower();
  private rig = new THREE.Group();
  private wings: { arm: THREE.Group; hand: THREE.Group; s: number }[] = [];
  private head = new THREE.Group();
  private tail = new THREE.Group();
  private legs = new THREE.Group();
  private t = Math.random() * 10;
  private ang = Math.random() * 6;
  private beat = 0;
  private flapK = 0;
  private flapT = 0;
  private prevYaw = 0;
  private roll = 0;
  private dive = 0;
  private want = new THREE.Vector3();
  private trail: THREE.Sprite[] = [];

  constructor() {
    const holder = new THREE.Group();
    holder.add(this.rig);
    this.group.add(holder);
    const sh = blobShadow(0.55);
    (sh.material as THREE.MeshBasicMaterial).opacity = 0.5;
    this.shadow = sh;
    this.group.add(sh);
    const R = this.rig;
    R.userData.anim = true;
    const back = new THREE.Color(0x6e2a20);
    const cream = new THREE.Color(0xf4e0bc);
    const bar = new THREE.Color(0x5a2c1c);
    R.add(painted(paint('falBody', loft('falBody', [[-0.17, 0.0, 0.004, 0.004], [-0.14, 0.0, 0.03, 0.022], [-0.05, 0.0, 0.056, 0.05, 0.052], [0.05, 0.004, 0.067, 0.058, 0.068], [0.11, 0.014, 0.055, 0.05, 0.055], [0.155, 0.024, 0.03, 0.03], [0.17, 0.026, 0.004, 0.004]], 14, 18), (x, y, z, o) => {
      o.copy(back);
      const b = Math.max(0, Math.sin(z * 150 + Math.sin(x * 60) * 0.8));
      const c = ss(0.012, -0.012, y);
      o.lerp(_tmp.copy(cream).lerp(bar, b * b * 0.75), c);
    }), {}));
    // Голова: тёмная шапочка и «усы», жёлтая восковица, крючковатый клюв
    const H = this.head;
    H.userData.anim = true;
    H.position.set(0, 0.045, 0.165);
    R.add(H);
    H.add(painted(paint('falHead', loft('falHead', [[-0.06, -0.012, 0.012, 0.012], [-0.04, 0, 0.041, 0.036], [0.0, 0.006, 0.049, 0.043], [0.035, 0.002, 0.038, 0.034], [0.055, -0.004, 0.02, 0.02], [0.06, -0.004, 0.003, 0.003]], 14, 14), (x, y, z, o) => {
      const cap = ss(-0.004, 0.01, y + z * 0.12);
      const whisk = ss(0.016, 0.006, Math.abs(z - 0.018 + y * 0.35)) * ss(0.018, 0.03, Math.abs(x));
      o.copy(cream).lerp(_tmp.set(0x4a1c18), Math.max(cap, whisk));
    }), {}));
    H.add(part(G.sphere(0.017, 10, 8), 0xf0b830, { pos: [0, -0.002, 0.055], scale: [1, 0.85, 0.9], outline: false }));
    H.add(part(tube('falBeak', [[0, 0, 0.055], [0, 0.0, 0.078], [0, -0.012, 0.092], [0, -0.028, 0.093]], 0.0145, 0.002, 8, 10), 0x2c2a30, { rough: 0.3, outline: false }));
    for (const s of [-1, 1]) {
      H.add(part(G.sphere(0.0125, 10, 8), 0xf0b830, { pos: [s * 0.035, 0.012, 0.026], outline: false }));
      H.add(part(G.sphere(0.0105, 10, 8), 0x120c0a, { pos: [s * 0.0385, 0.0125, 0.0275], rough: 0.05, outline: false }));
      const sp = new THREE.Mesh(G.sphere(0.0032, 5, 4), toon(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1 }));
      sp.position.set(s * 0.046, 0.017, 0.032);
      H.add(sp);
    }
    // Крылья: рука (второстепенные маховые) и кисть (первостепенные веером), кроющие — рядами черепицей
    const W0 = 0x7a2c20;
    const W1 = 0xff9238;
    for (const s of [-1, 1]) {
      const arm = bone(R, s * 0.045, 0.03, 0.07);
      const hand = bone(arm, s * 0.2, 0, 0.015);
      arm.add(part(tube(`falArm${s}`, [[0, 0, 0], [s * 0.1, 0.006, 0.03], [s * 0.2, 0, 0.015]], 0.022, 0.014, 8, 8), 0x6e2a20, { outline: false }));
      hand.add(part(tube(`falHand${s}`, [[0, 0, 0], [s * 0.07, 0, 0.004], [s * 0.15, 0, -0.03]], 0.014, 0.004, 8, 8), 0x6e2a20, { outline: false }));
      const nS = fine() ? 7 : 5;
      for (let i = 0; i < nS; i++) {
        const k = i / (nS - 1);
        arm.add(painted(quill('sec', 0.19, 0.052, W0, 0xe0702c), { pos: [s * (0.015 + k * 0.185), -0.002 - i * 0.0012, 0.012], rot: [0, s * (0.02 - k * 0.1), s * 0.04], side: THREE.DoubleSide }));
      }
      const nP = fine() ? 9 : 6;
      for (let i = 0; i < nP; i++) {
        const k = i / (nP - 1);
        const L = 0.2 + Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.62) * 0.14;
        hand.add(painted(quill(`pri${i}`, L, 0.044 - k * 0.008, W0, W1, 4), { pos: [s * k * 0.14, -0.002 - i * 0.0013, 0.004 - k * 0.028], rot: [0, -s * (0.12 + k * 1.12), 0], side: THREE.DoubleSide }));
      }
      for (const [row, len, col, tip] of [[0, 0.115, 0x5a221a, 0x9a3a24], [1, 0.068, 0x44181a, 0x7a2c20]] as const) {
        const n = fine() ? 9 : 6;
        for (let i = 0; i < n; i++) {
          const k = i / (n - 1);
          const onHand = k > 0.6;
          const q = onHand ? (k - 0.6) / 0.4 : k / 0.6;
          (onHand ? hand : arm).add(painted(quill(`cov${row}`, len, 0.05, col, tip, 0), { pos: [s * (onHand ? q * 0.12 : 0.01 + q * 0.19), 0.006 + row * 0.006, 0.02 - row * 0.002 - (onHand ? q * 0.02 : 0)], rot: [-0.05, onHand ? -s * (0.1 + q * 0.95) : 0, 0], side: THREE.DoubleSide }));
        }
      }
      this.wings.push({ arm, hand, s });
    }
    // Хвост веером с огненной каймой
    const T = this.tail;
    T.userData.anim = true;
    T.position.set(0, 0.0, -0.13);
    R.add(T);
    const nT = fine() ? 9 : 5;
    for (let i = 0; i < nT; i++) {
      const u = (i / (nT - 1)) * 2 - 1;
      T.add(painted(quill('tail', 0.21, 0.042, 0x7a2c20, 0xffb04a, 5), { pos: [u * 0.018, -Math.abs(u) * 0.004, 0], rot: [0, -u * 0.42, 0], side: THREE.DoubleSide }));
    }
    // Лапы поджаты; кожаные опутенки и золотой бубенчик
    const Lg = this.legs;
    Lg.userData.anim = true;
    Lg.position.set(0, -0.045, -0.01);
    R.add(Lg);
    for (const s of [-1, 1]) {
      Lg.add(part(limb(0.024, 0.012, 0.05, 0.1, 8), 0xd8bc94, { pos: [s * 0.03, 0, 0], rot: [0.7, 0, 0], outline: false }));
      Lg.add(part(G.cyl(0.007, 0.006, 0.05, 6), 0xf0b830, { pos: [s * 0.03, -0.045, -0.058], rot: [1.0, 0, 0], outline: false }));
      for (const k of [-1, 0, 1]) Lg.add(part(tube(`falToe${s}${k}`, [[0, 0, 0], [k * 0.012, -0.008, -0.018], [k * 0.018, -0.024, -0.024]], 0.006, 0.0015, 5, 6), k ? 0xf0b830 : 0x2a2220, { pos: [s * 0.03, -0.058, -0.08], outline: false }));
      if (fine()) Lg.add(part(G.box(0.008, 0.004, 0.14), 0xa82620, { pos: [s * 0.036, -0.052, -0.13], rot: [0.12, s * 0.12, 0], outline: false }));
    }
    Lg.add(part(G.sphere(0.012, 8, 6), 0xffc93c, { pos: [0.036, -0.045, -0.2], outline: false }));
    bake(holder);
    // Искры заката с кончиков крыльев
    for (let i = 0; i < (fine() ? 6 : 0); i++) {
      const h = halo(0xff5a14, 0.12, 0);
      this.group.add(h);
      this.trail.push(h);
    }
  }
  private shadow: THREE.Mesh;
  private trailT = 0;
  private trailI = 0;
  private trailAge: number[] = [];
  private trailPos: THREE.Vector3[] = [];

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    this.t += dt;
    const t = this.t;
    const f = this.f;
    const mv = Math.min(1, s.speed * 1.5);
    this.dive += ((s.cast < 0.35 && !s.dead ? 1 : 0) - this.dive) * damp(s.cast < 0.35 ? 10 : 3, dt);
    this.ang += dt * (1.55 - mv * 0.5);
    // На месте — круги над хозяином, в беге — за правым плечом с раскачкой
    const cx = Math.cos(this.ang) * 1.05;
    const cz = Math.sin(this.ang) * 1.05;
    const c = Math.cos(root.rotation.y);
    const sn = Math.sin(root.rotation.y);
    Follower.at(root, 0.75 + Math.sin(t * 1.1) * 0.25, 2.0, -0.55, this.want);
    const w = this.want;
    const d = this.dive * 1.5;
    w.set(THREE.MathUtils.lerp(root.position.x + cx, w.x, mv) + sn * d, root.position.y + 1.95 + Math.sin(t * 0.9) * 0.14 + (s.dead ? 0.5 : 0) - this.dive * 0.55, THREE.MathUtils.lerp(root.position.z + cz, w.z, mv) + c * d);
    if (f.snap(w, root.rotation.y)) this.prevYaw = f.yaw;
    const k = damp(5 + this.dive * 4, dt);
    const nx = (w.x - f.pos.x) * k;
    const ny = (w.y - f.pos.y) * k;
    const nz = (w.z - f.pos.z) * k;
    f.pos.x += nx;
    f.pos.y += ny;
    f.pos.z += nz;
    if (dt > 0) f.vel.lerp(this.want.set(nx / dt, ny / dt, nz / dt), damp(8, dt));
    const hs = Math.hypot(f.vel.x, f.vel.z);
    const aim = hs > 0.4 ? Math.atan2(f.vel.x, f.vel.z) : root.rotation.y;
    f.yaw += wrap(aim - f.yaw) * damp(7, dt);
    if (dt > 0) {
      const yr = THREE.MathUtils.clamp(wrap(f.yaw - this.prevYaw) / dt, -4, 4);
      this.roll += (-yr * 0.24 - this.roll) * damp(6, dt);
    }
    this.prevYaw = f.yaw;
    f.place(root, this.group);
    this.shadow.position.y = 0.035 - this.group.position.y;
    // Взмахи сериями, между ними планирует; догоняет хозяина или набирает высоту — машет без пауз
    this.flapT -= dt;
    if (this.flapT < 0) this.flapT = 2.6 + Math.random() * 1.5;
    const need = this.dive > 0.4 ? 0 : Math.max(this.flapT < 1.1 ? 1 : 0.12, mv, ny > 0.02 ? 1 : 0);
    this.flapK += (need - this.flapK) * damp(6, dt);
    this.beat += dt * (9 + mv * 5) * (0.35 + this.flapK * 0.65);
    const a = this.flapK;
    const up = Math.sin(this.beat);
    const lag = Math.sin(this.beat - 1.15);
    for (const W of this.wings) {
      const fold = this.dive;
      W.arm.rotation.z = W.s * (0.16 + up * 0.62 * a - fold * 0.1);
      W.arm.rotation.y = W.s * (fold * 0.75 + Math.max(0, -up) * 0.12 * a);
      W.hand.rotation.z = W.s * (-0.06 + lag * 0.6 * a);
      W.hand.rotation.y = W.s * (fold * 0.95 + Math.max(0, up) * 0.3 * a);
    }
    this.rig.position.y = -up * 0.045 * a;
    this.rig.rotation.set(THREE.MathUtils.clamp(-f.vel.y * 0.25, -0.5, 0.7) + this.dive * 0.35, 0, this.roll, 'YXZ');
    this.head.rotation.x = -this.rig.rotation.x * 0.7;
    this.head.rotation.z = -this.roll * 0.75;
    this.head.rotation.y = Math.sin(t * 0.8) * 0.35 * (1 - mv);
    this.tail.rotation.x = 0.06 + Math.sin(this.beat - 0.6) * 0.12 * a;
    this.tail.rotation.z = -this.roll * 0.4;
    this.tail.scale.x = 1.15 - this.dive * 0.6 - mv * 0.2;
    this.legs.rotation.x = Math.sin(this.beat) * 0.05;
    // След: гаснущие искры остаются в воздухе
    if (this.trail.length && dt > 0) {
      this.trailT -= dt;
      if (this.trailT < 0 && hs > 0.6) {
        this.trailT = 0.09;
        const i = this.trailI++ % this.trail.length;
        const side = this.trailI % 2 ? 1 : -1;
        this.trailAge[i] = 0;
        (this.trailPos[i] ??= new THREE.Vector3()).set(f.pos.x + Math.cos(f.yaw) * 0.42 * side, f.pos.y + up * 0.1 * a, f.pos.z - Math.sin(f.yaw) * 0.42 * side);
      }
      this.trail.forEach((h, i) => {
        const age = (this.trailAge[i] = (this.trailAge[i] ?? 9) + dt);
        const p = this.trailPos[i];
        const o = age < 0.55 && p ? 1 - age / 0.55 : 0;
        h.material.opacity = o * 0.6;
        h.visible = o > 0;
        if (!o) return;
        const dx = p.x - f.pos.x;
        const dz = p.z - f.pos.z;
        const cy = Math.cos(f.yaw);
        const sy = Math.sin(f.yaw);
        h.position.set(dx * cy - dz * sy, p.y - f.pos.y - age * 0.15, dx * sy + dz * cy);
        h.scale.setScalar(0.05 + o * 0.1);
      });
    }
  }

  dispose() {
    disposeSprites(this.group);
    (this.shadow.material as THREE.Material).dispose();
  }
}
const _tmp = new THREE.Color();

// ------------------------------------------------------------------ шейдер призрачного пламени

export const NOISE = /* glsl */ `
  float ch(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
  float cn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
  float cf(vec2 p) { return cn(p) * 0.6 + cn(p * 2.1 + 7.3) * 0.28 + cn(p * 4.3 + 1.7) * 0.12; }`;

/**
 * Пламя на развёртке: v = 0 — основание, 1 — кончики языков. wrapU — сколько ячеек шума по кругу (целое:
 * шум зациклен, шва нет). Обычное смешивание — видно и на светлом песке, сердцевина светится.
 */
export function flameMat(c0: number, c1: number, c2: number, wrapU: number, speed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { time: TIME, c0: { value: new THREE.Color(c0) }, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) }, power: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform float time; uniform vec3 c0; uniform vec3 c1; uniform vec3 c2; uniform float power;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      ${NOISE}
      float loopN(vec2 p, float w) { float k = fract(p.x / w); return mix(cf(vec2(k * w, p.y)), cf(vec2(k * w - w + 31.0, p.y)), smoothstep(0.75, 1.0, k)); }
      void main() {
        float v = vUv.y;
        float t = time * ${speed.toFixed(2)};
        float a0 = vUv.x * ${wrapU.toFixed(1)};
        // Шов по кругу: смешиваем начало и конец
        float n = mix(cf(vec2(a0, v * 2.2 - t)), cf(vec2(a0 - ${wrapU.toFixed(1)}, v * 2.2 - t)), smoothstep(0.7, 1.0, vUv.x));
        float tongue = n * 1.5 - v * 1.15 + 0.12;
        float a = smoothstep(0.0, 0.42, tongue) * smoothstep(0.0, 0.06, v + 0.03);
        vec3 col = mix(c2, c1, smoothstep(0.0, 0.45, tongue));
        col = mix(col, c0, smoothstep(0.62, 1.25, tongue));
        gl_FragColor = vec4(col, a * power * 0.92);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  });
}

// ------------------------------------------------------------------ аура вороньего клинка

/** Аура Синего Пламени: два встречных рунных круга, кольцо синего огня и три призрачных клинка на орбите. */
class AbyssAura implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.55, 0, 0] as [number, number, number], c: [0, 0.3, 0] as [number, number, number], r: 1.12 };
  private discs: THREE.Mesh[] = [];
  private flame: THREE.Mesh;
  private fire: THREE.ShaderMaterial;
  private blades: THREE.Group[] = [];
  private spin = new THREE.Group();
  private t = 0;
  private a = 0;
  private k = 1;
  private blaze = 0;
  private embers: { s: THREE.Sprite; p: number; a: number }[] = [];
  private mats: THREE.Material[] = [];

  constructor() {
    const G0 = this.group;
    for (const [i, size, col, op] of [[0, 2.35, 0x2c0f4a, 0.62], [1, 2.35, 0x5a92ff, 0.95], [2, 1.5, 0xb060ff, 0.85]] as const) {
      const m = new THREE.MeshBasicMaterial({ map: i === 0 ? softTex() : abyssTex(i - 1), color: col, transparent: true, opacity: op, depthWrite: false, toneMapped: i === 0 });
      const d = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), m);
      d.position.y = 0.045 + i * 0.006;
      d.renderOrder = 2 + i;
      d.userData.op = op;
      G0.add(d);
      this.discs.push(d);
      this.mats.push(m);
    }
    this.fire = flameMat(0xe2eeff, 0x2f6cff, 0x5a2cd8, 14, 1.1);
    this.mats.push(this.fire);
    this.flame = new THREE.Mesh(
      cached('abyssRing', () => new THREE.CylinderGeometry(1.06, 0.94, 0.62, seg(36), 6, true)),
      this.fire,
    );
    this.flame.position.y = 0.33;
    this.flame.renderOrder = 6;
    G0.add(this.flame, this.spin);
    // Клинок-полумесяц с гравировкой и гаснущим следом-дугой
    const moon: [number, number][] = [];
    for (let i = 0; i <= 14; i++) moon.push([Math.cos(-1.15 + (i / 14) * 2.3) * 0.2 - 0.12, Math.sin(-1.15 + (i / 14) * 2.3) * 0.24]);
    for (let i = 14; i >= 0; i--) moon.push([Math.cos(-1.0 + (i / 14) * 2.0) * 0.17 - 0.145, Math.sin(-1.0 + (i / 14) * 2.0) * 0.19]);
    const trail = cached('abyssTrail', () => {
      const n = seg(14);
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= n; i++) {
        const a = -(i / n) * 1.25;
        for (const h of [-1, 1]) {
          pos.push(Math.cos(a) * 1.0, h * 0.15 * (1 - (i / n) * 0.55), -Math.sin(a) * 1.0);
          uv.push(i / n, (h + 1) / 2);
        }
      }
      for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    });
    const tm = new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color(0x4a86ff) }, power: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 c; uniform float power; varying vec2 vUv;
        void main(){ float e = 1.0 - abs(vUv.y * 2.0 - 1.0); float f = 1.0 - vUv.x; gl_FragColor = vec4(mix(vec3(0.45, 0.15, 0.8), c, f), smoothstep(0.0, 0.7, e) * f * f * 0.75 * power);
        #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    });
    this.trailM = tm;
    this.mats.push(tm);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group();
      arm.rotation.y = (i / 3) * Math.PI * 2;
      const b = new THREE.Group();
      b.position.x = 1.0;
      const m = new THREE.Mesh(plate('abyssBlade', moon, 0.022, 0.007), toon(0xa0c0ff, { emissive: 0x2a5cf0, emissiveIntensity: 0.9, rough: 0.2, metal: 0.4 }));
      m.rotation.y = Math.PI / 2;
      b.add(m);
      b.add(halo(0x4a86ff, 0.55, 0.3));
      arm.add(b, new THREE.Mesh(trail, tm));
      this.spin.add(arm);
      this.blades.push(b);
    }
    const n = [0, 0, 7, 10][DETAIL.level];
    for (let i = 0; i < n; i++) {
      const s = halo(i % 3 ? 0x6aa0ff : 0xb478ff, 0.1, 0);
      G0.add(s);
      this.embers.push({ s, p: i / n, a: i * 2.4 });
    }
  }
  private trailM: THREE.ShaderMaterial;

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    this.t += dt;
    const t = this.t;
    this.k += ((s.dead ? 0 : 1) - this.k) * damp(4, dt);
    this.blaze += ((s.cast < 0.6 && !s.dead ? 1 : 0) - this.blaze) * damp(8, dt);
    const { k, blaze } = this;
    this.group.visible = k > 0.02;
    // Круг не крутится вместе с героем
    this.group.rotation.y = -root.rotation.y;
    this.discs[1].rotation.y = t * 0.45;
    this.discs[2].rotation.y = -t * 0.8;
    this.discs.forEach((d, i) => {
      (d.material as THREE.MeshBasicMaterial).opacity = d.userData.op * k * (i ? 0.82 + Math.sin(t * 2.6 + i) * 0.12 + blaze * 0.1 : 1);
      d.scale.setScalar((0.6 + 0.4 * k) * (1 + (i === 1 ? blaze * 0.06 : 0)));
    });
    this.fire.uniforms.power.value = k * (0.8 + blaze * 0.2);
    this.flame.scale.set(1, (1 + blaze * 0.7) * (0.3 + 0.7 * k), 1);
    this.flame.position.y = 0.02 + 0.31 * this.flame.scale.y;
    this.a += dt * (1.5 + blaze * 5);
    this.spin.rotation.y = this.a;
    this.spin.scale.setScalar(Math.max(0.001, k) * (1 + blaze * 0.12));
    this.trailM.uniforms.power.value = k * (0.7 + blaze * 0.3);
    this.blades.forEach((b, i) => {
      const y = 0.98 + Math.sin(t * 1.6 + i * 2.1) * 0.12;
      b.parent!.position.y = y;
      b.rotation.x = Math.sin(t * 1.3 + i) * 0.18;
      b.rotation.z = -0.22;
    });
    for (const e of this.embers) {
      e.p += dt * 0.5;
      if (e.p > 1) {
        e.p -= 1;
        e.a = Math.random() * 6.28;
      }
      e.s.position.set(Math.cos(e.a + e.p) * (1.0 - e.p * 0.25), 0.1 + e.p * 1.5, Math.sin(e.a + e.p) * (1.0 - e.p * 0.25));
      e.s.material.opacity = Math.sin(e.p * Math.PI) * 0.85 * k;
      e.s.scale.setScalar(0.11 - e.p * 0.06);
    }
  }

  dispose() {
    disposeSprites(this.group);
    for (const d of this.discs) d.geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}

// ------------------------------------------------------------------ духи призывателя

/** Маска предка: выпуклая костяная личина (лицом к +z), роспись и черты зверя. */
function buildMask(kind: number): { g: THREE.Group; eyes: THREE.Mesh } {
  const g = new THREE.Group();
  const col = [0xd8442c, 0x1ea2a8, 0xe0a030, 0x8a4ad0][kind];
  const shell = cached('maskShell', () => {
    const s = new THREE.SphereGeometry(0.15, seg(18), seg(14), 0, Math.PI, 0, Math.PI);
    const p = s.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 0.15;
      const nar = 1 - 0.32 * Math.max(0, -y) ** 1.4;
      p.setXYZ(i, p.getX(i) * 0.9 * nar, y * 0.19 - (y < 0 ? 0.01 : 0), p.getZ(i) * (0.72 - 0.1 * y));
    }
    s.computeVertexNormals();
    return s;
  });
  const bone0 = new THREE.Color(0xeee0c4);
  const pc = new THREE.Color(col);
  g.add(painted(paint(`mask${kind}`, shell, (x, y, z, o) => {
    o.copy(bone0).multiplyScalar(0.92 + 0.08 * Math.sin(y * 90 + x * 30));
    // Роспись: полосы на скулах, лоб, подбородок — у каждого своя
    const stripe = kind === 0 ? ss(0.014, 0.008, Math.abs(y + 0.045 + Math.abs(x) * 0.35)) : kind === 1 ? ss(0.016, 0.01, Math.abs(x)) * ss(0.03, 0.05, y) + ss(-0.1, -0.12, y) : kind === 2 ? ss(0.078, 0.07, Math.hypot(Math.abs(x) - 0.052, y - 0.02)) * 0.85 : ss(0.05, 0.07, y - Math.abs(x) * 0.5);
    o.lerp(pc, Math.min(1, stripe) * 0.95);
  }), { rough: 0.7, side: THREE.DoubleSide }));
  // Обод и глазницы
  for (const s of [-1, 1]) {
    const big = kind === 2 ? 1.5 : 1;
    g.add(part(G.sphere(0.034 * big, 12, 8), 0x140e18, { pos: [s * 0.052, 0.022, 0.082], scale: [1.05, kind === 2 ? 1 : 0.72, 0.55], rot: [0, s * 0.45, s * (kind === 2 ? 0 : 0.28)], outline: false }));
    if (kind !== 2) g.add(part(G.capsule(0.013, 0.055), 0xd8c8a4, { pos: [s * 0.052, 0.058, 0.092], rot: [0, s * -0.35, Math.PI / 2 + s * 0.3], outline: false }));
  }
  const eyeG = cached(`maskEyes${kind === 2 ? 1 : 0}`, () => {
    const r = kind === 2 ? 0.024 : 0.014;
    const a = new THREE.SphereGeometry(r, 10, 8).translate(-0.052, 0.022, 0.1);
    const b = new THREE.SphereGeometry(r, 10, 8).translate(0.052, 0.022, 0.1);
    const pos = [...(a.toNonIndexed().attributes.position.array as Float32Array), ...(b.toNonIndexed().attributes.position.array as Float32Array)];
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    m.computeVertexNormals();
    return m;
  });
  const eyes = new THREE.Mesh(eyeG, glow(kind === 2 ? 0xffe27a : 0x9af6ff, 1, false));
  const teeth = (y: number, n: number, w: number, h: number) => {
    for (let i = 0; i < n; i++) g.add(part(G.cone(0.008, h, 5), 0xfffaf0, { pos: [((i + 0.5) / n - 0.5) * w, y, 0.106], rot: [Math.PI, 0, 0], outline: false }));
  };
  if (kind === 0) {
    // Медведь: широкая морда, круглые уши, клыки
    g.add(part(G.sphere(0.05, 12, 8), 0xeee0c4, { pos: [0, -0.045, 0.1], scale: [1.1, 0.8, 1], outline: false }));
    g.add(part(G.sphere(0.02, 8, 6), 0x2a1a18, { pos: [0, -0.028, 0.15], scale: [1.3, 0.8, 0.8], outline: false }));
    g.add(part(G.box(0.07, 0.014, 0.03), 0x140e18, { pos: [0, -0.085, 0.092], outline: false }));
    teeth(-0.09, 4, 0.07, 0.03);
    for (const s of [-1, 1]) g.add(part(G.sphere(0.042, 10, 8), 0xd8442c, { pos: [s * 0.105, 0.15, 0.02], scale: [1, 1, 0.5], outline: false }));
  } else if (kind === 1) {
    // Олень: длинная личина, ветвистые рога с кольцами
    g.add(part(G.sphere(0.03, 10, 8), 0xeee0c4, { pos: [0, -0.06, 0.1], scale: [0.9, 1.9, 0.9], outline: false }));
    for (const s of [-1, 1]) {
      g.add(part(tube(`mAnt${s}`, [[s * 0.05, 0.15, 0.03], [s * 0.12, 0.24, 0.0], [s * 0.13, 0.33, 0.02], [s * 0.2, 0.41, 0.0]], 0.016, 0.004, 7, 14), 0xc8a878, { outline: false }));
      g.add(part(tube(`mAntB${s}`, [[s * 0.115, 0.235, 0.0], [s * 0.19, 0.27, 0.02], [s * 0.22, 0.32, 0.02]], 0.011, 0.003, 6, 8), 0xc8a878, { outline: false }));
      g.add(part(tube(`mAntC${s}`, [[s * 0.13, 0.33, 0.02], [s * 0.1, 0.39, 0.03], [s * 0.1, 0.43, 0.03]], 0.009, 0.003, 6, 8), 0xc8a878, { outline: false }));
      g.add(part(G.torus(0.018, 0.006, Math.PI * 2, 6, 12), 0xffc93c, { pos: [s * 0.075, 0.185, 0.018], rot: [Math.PI / 2, s * 0.6, 0], outline: false }));
    }
  } else if (kind === 2) {
    // Сова: круглые глаза в дисках, клюв, перьевые «ушки»
    g.add(part(G.cone(0.022, 0.07, 6), 0x3a2a22, { pos: [0, -0.02, 0.118], rot: [Math.PI - 0.35, 0, 0], outline: false }));
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.add(part(G.cone(0.022, 0.13 - i * 0.025, 5), [0xe0a030, 0x7a4a2a, 0xeee0c4][i], { pos: [s * (0.085 + i * 0.022), 0.17 - i * 0.03, 0.02], rot: [0, 0, -s * (0.35 + i * 0.35)], scale: [1, 1, 0.45], outline: false }));
  } else {
    // Ворон: длинный клюв, гребень тёмных перьев
    g.add(part(tube('mBeak', [[0, 0.0, 0.09], [0, -0.02, 0.17], [0, -0.07, 0.22], [0, -0.115, 0.225]], 0.036, 0.004, 8, 14), 0x2e2834, { rough: 0.4, outline: false }));
    for (let i = 0; i < 5; i++) g.add(part(G.cone(0.02, 0.15 - Math.abs(i - 2) * 0.02, 5), i % 2 ? 0x8a4ad0 : 0x3a3044, { pos: [(i - 2) * 0.04, 0.2 - Math.abs(i - 2) * 0.018, 0.0], rot: [-0.25, 0, -(i - 2) * 0.24], scale: [1, 1, 0.45], outline: false }));
  }
  // Тесёмки с бусинами под подбородком
  if (fine()) for (const s of [-1, 0, 1]) for (let i = 0; i < 3; i++) g.add(part(G.sphere(0.009, 6, 5), i % 2 ? 0xffc93c : col, { pos: [s * 0.045, -0.17 - i * 0.022 + Math.abs(s) * 0.035, 0.045], outline: false }));
  return { g, eyes };
}

/** Духи Первых Предков: четыре маски зверей в призрачном пламени кружат вокруг призывателя вместо простых огоньков. */
class Ancestors implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.1, 0, 0] as [number, number, number], c: [0, 0.02, 0] as [number, number, number], r: 0.36 };
  private list: { g: THREE.Group; mask: THREE.Group; eyes: THREE.Mesh; tail: THREE.Mesh; h: THREE.Sprite }[] = [];
  private mats: THREE.ShaderMaterial[] = [];
  private a = Math.random() * 6;
  private t = Math.random() * 10;
  private k = 1;
  private blaze = 0;
  private lagX = 0;
  private lagZ = 0;
  private prev = new THREE.Vector3(NaN, 0, 0);

  constructor(only = -1) {
    const tailG = cached('spiritTail', () => {
      // Капля-пламя: от затылка маски назад (−z), развёртка v — вдоль хвоста
      const pts: THREE.Vector2[] = [];
      const n = 14;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push(new THREE.Vector2(Math.max(0.001, 0.15 * Math.sqrt(1 - Math.pow(t, 1.6)) * (0.75 + 0.45 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5))), t * 0.62));
      }
      return new THREE.LatheGeometry(pts, seg(14)).rotateX(-Math.PI / 2);
    });
    const kinds = only >= 0 ? [only] : [0, 1, 2, 3];
    for (const kind of kinds) {
      const g = new THREE.Group();
      const { g: mask, eyes } = buildMask(kind);
      const m = kind % 2 ? flameMat(0xf0e6ff, 0xa06cff, 0x4a22c0, 5, 1.3) : flameMat(0xe8ffff, 0x4adcf4, 0x1866c8, 5, 1.3);
      this.mats.push(m);
      const tail = new THREE.Mesh(tailG, m);
      tail.position.z = 0.02;
      tail.renderOrder = 5;
      const h = halo(kind % 2 ? 0xa078ff : 0x5ae4ff, 0.75, 0.3);
      const holder = new THREE.Group();
      holder.add(mask);
      bake(holder);
      g.add(holder, eyes, tail, h);
      g.scale.setScalar(1.3);
      this.group.add(g);
      this.list.push({ g, mask: holder, eyes, tail, h });
    }
    this.solo = only >= 0;
  }
  private solo: boolean;

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    this.t += dt;
    const t = this.t;
    this.k += ((s.dead ? 0.35 : 1) - this.k) * damp(3, dt);
    this.blaze += ((s.cast < 0.7 && !s.dead ? 1 : 0) - this.blaze) * damp(7, dt);
    if (this.solo) return;
    // Хоровод чуть отстаёт от бегущего хозяина и не вращается вместе с ним
    if (Number.isNaN(this.prev.x) || this.prev.distanceToSquared(root.position) > 9) this.lagX = this.lagZ = 0;
    else {
      this.lagX = (this.lagX - (root.position.x - this.prev.x)) * (1 - damp(7, dt));
      this.lagZ = (this.lagZ - (root.position.z - this.prev.z)) * (1 - damp(7, dt));
    }
    this.prev.copy(root.position);
    const ry = -root.rotation.y;
    this.group.rotation.y = ry;
    this.group.position.set(0, 0, 0);
    this.a += dt * (1.05 + this.blaze * 3.2) * (0.3 + 0.7 * this.k);
    const R = 1.02 + this.blaze * 0.16;
    this.list.forEach((e, i) => {
      const a = this.a + (i / this.list.length) * Math.PI * 2;
      const tilt = Math.sin(a + 0.6) * 0.16;
      e.g.position.set(Math.cos(a) * R + this.lagX, (1.38 + tilt + Math.sin(t * 1.9 + i * 1.7) * 0.07) * (0.35 + 0.65 * this.k), -Math.sin(a) * R + this.lagZ);
      // Личина смотрит наружу и вперёд по ходу хоровода, пламя тянется следом
      const out = Math.atan2(Math.cos(a), -Math.sin(a));
      e.g.rotation.set(0, out, 0);
      e.mask.rotation.set(-0.1 + Math.sin(t * 1.4 + i) * 0.08, 0.35, Math.sin(t * 1.1 + i * 2) * 0.12);
      e.eyes.rotation.copy(e.mask.rotation);
      e.tail.rotation.set(0.55 + Math.sin(t * 2.3 + i) * 0.08, 1.05 + this.blaze * 0.25, 0);
      e.tail.scale.set(1, 1, 0.85 + Math.sin(t * 5 + i * 2) * 0.08 + this.blaze * 0.45);
      this.mats[i].uniforms.power.value = this.k * 0.92;
      e.eyes.scale.setScalar(1 + this.blaze * 0.12);
      e.h.material.opacity = (0.22 + Math.sin(t * 3 + i) * 0.05 + this.blaze * 0.3) * this.k;
    });
  }

  dispose() {
    disposeSprites(this.group);
    for (const m of this.mats) m.dispose();
  }
}

// ------------------------------------------------------------------ луна оборотня

/** Малая Кровавая Луна: шар в кратерах за плечом, багровый ореол, лунная пыль кольцом и отсвет на земле. */
class BloodMoon implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0, -0.5, 0] as [number, number, number], c: [0, 0, 0] as [number, number, number], r: 0.44 };
  private f = new Follower();
  private moon: THREE.Mesh;
  private mat: THREE.MeshStandardMaterial;
  private halos: THREE.Sprite[] = [];
  private ring = new THREE.Group();
  private rocks: THREE.Mesh[] = [];
  private mist: THREE.Mesh;
  private mistM: THREE.ShaderMaterial;
  private pool: THREE.Mesh;
  private t = Math.random() * 10;
  private k = 1;
  private blaze = 0;

  constructor() {
    const tex = moonTex();
    this.mat = new THREE.MeshStandardMaterial({ map: tex, color: 0xd8a8a0, roughness: 0.95, metalness: 0, emissive: 0xff2a18, emissiveMap: tex, emissiveIntensity: 0.3, bumpMap: tex, bumpScale: 4, envMapIntensity: 0.25 });
    this.moon = new THREE.Mesh(cached('moon', () => new THREE.SphereGeometry(0.29, seg(24), seg(16))), this.mat);
    this.group.add(this.moon);
    for (const [size, op, col] of [[1.05, 0.6, 0xff2a14], [1.9, 0.3, 0xb00c20]] as const) {
      const h = halo(col, size, op);
      h.userData.op = op;
      h.userData.size = size;
      this.halos.push(h);
      this.group.add(h);
    }
    // Кольцо лунной пыли — диск с полосами, наклонённый, как у планеты
    this.mistM = new THREE.ShaderMaterial({
      uniforms: { time: TIME, power: { value: 1 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float time; uniform float power; varying vec2 vP;
        ${NOISE}
        void main(){
          float r = length(vP); float a = atan(vP.y, vP.x);
          float b = smoothstep(0.36, 0.41, r) * (1.0 - smoothstep(0.5, 0.58, r));
          float s = 0.35 + 0.65 * cn(vec2(r * 46.0, 3.0));
          float d = 0.55 + 0.45 * cn(vec2(cos(a - time * 0.5), sin(a - time * 0.5)) * 4.0 + r * 9.0);
          gl_FragColor = vec4(mix(vec3(0.55, 0.05, 0.06), vec3(1.0, 0.42, 0.22), s), b * s * d * 0.85 * power);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    });
    this.mist = new THREE.Mesh(cached('moonRing', () => new THREE.RingGeometry(0.34, 0.6, seg(32), 1)), this.mistM);
    this.mist.rotation.set(-1.15, 0.28, 0);
    this.group.add(this.mist);
    // Осколки на орбите
    this.ring.rotation.set(0.42, 0, 0.28);
    this.group.add(this.ring);
    const n = fine() ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(G.ico(0.022 + (i % 3) * 0.009, 0), toon(0x8a3a34, { emissive: 0x7a1410, emissiveIntensity: 0.7, rough: 0.8 }));
      const a = (i / n) * Math.PI * 2 + (i % 2) * 0.3;
      const r = 0.47 + (i % 3) * 0.045;
      m.position.set(Math.cos(a) * r, Math.sin(i * 2.7) * 0.03, Math.sin(a) * r);
      this.ring.add(m);
      this.rocks.push(m);
    }
    // Багровый лунный свет на земле
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softTex(), color: 0xd01820, transparent: true, opacity: 0.3, depthWrite: false }));
    this.pool.renderOrder = 2;
    this.group.add(this.pool);
  }

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    this.t += dt;
    const t = this.t;
    this.k += ((s.dead ? 0.35 : 1) - this.k) * damp(2.5, dt);
    this.blaze += ((s.cast < 0.8 && !s.dead ? 1 : 0) - this.blaze) * damp(6, dt);
    const { k, blaze } = this;
    this.f.chase(root, -0.78, 1.95 + Math.sin(t * 1.1) * 0.07 - (1 - k) * 0.9, -0.42, 5, dt);
    this.f.yaw = root.rotation.y * 0;
    this.f.place(root, this.group);
    this.moon.rotation.y = t * 0.22;
    this.moon.rotation.z = 0.2;
    this.mat.emissiveIntensity = (0.26 + Math.sin(t * 1.8) * 0.05 + blaze * 0.7) * k;
    this.halos.forEach((h, i) => {
      h.material.opacity = h.userData.op * k * (0.92 + Math.sin(t * 1.8 + i) * 0.08 + blaze * 0.6);
      h.scale.setScalar(h.userData.size * (1 + blaze * 0.22 + Math.sin(t * 1.8) * 0.03));
    });
    this.ring.rotation.y = t * 0.7;
    this.rocks.forEach((m, i) => m.rotation.set(t * (0.7 + i * 0.13), t * 0.9 + i, 0));
    this.mistM.uniforms.power.value = k;
    this.pool.position.y = 0.04 - this.group.position.y;
    (this.pool.material as THREE.MeshBasicMaterial).opacity = (0.26 + blaze * 0.16) * k;
  }

  dispose() {
    disposeSprites(this.group);
    this.mat.dispose();
    this.mistM.dispose();
    this.pool.geometry.dispose();
    (this.pool.material as THREE.Material).dispose();
  }
}

// ------------------------------------------------------------------ медный помощник гнома

/** Медный Помощник Кузнеца: паровой котелок с линзой-глазом, винтом на макушке, молотком и ключом в лапках. */
class CopperBot implements Companion {
  readonly group = new THREE.Group();
  readonly icon = { rot: [0.12, 0.5, 0] as [number, number, number], c: [0, 0.06, 0] as [number, number, number], r: 0.42 };
  private f = new Follower();
  private rig = new THREE.Group();
  private rotor = new THREE.Group();
  private arms: { sh: THREE.Group; el: THREE.Group; s: number }[] = [];
  private legs: THREE.Group[] = [];
  private lids: THREE.Group[] = [];
  private gear = new THREE.Group();
  private needle = new THREE.Group();
  private puffs: { m: THREE.Sprite; p: number; x: number; z: number }[] = [];
  private blur: THREE.Mesh;
  private lens: THREE.Sprite;
  private t = Math.random() * 10;
  private blink = 3;
  private spin = 0;
  private down = 0;
  private work = 0;

  constructor() {
    const holder = new THREE.Group();
    holder.add(this.rig);
    this.group.add(holder);
    const R = this.rig;
    R.userData.anim = true;
    const met = fine() ? metalTex() : undefined;
    const CU = { metal: 0.85, rough: 0.34, map: met, outline: false } as const;
    const copper = 0xd07a44;
    const dark = 0x8a4a2a;
    const brass = 0xe0b050;
    const steel = 0x8a8e96;
    // Котёл: пузатый корпус, пояса с клёпками, выпуклое дно
    R.add(part(lathe('botBody', [[0.001, -0.19], [0.07, -0.18], [0.13, -0.14], [0.165, -0.07], [0.17, 0.0], [0.155, 0.075], [0.12, 0.13], [0.075, 0.155], [0.001, 0.16]], 24), copper, CU));
    for (const [y, r] of [[-0.075, 0.166], [0.07, 0.158]] as const) {
      R.add(part(G.torus(r, 0.011, Math.PI * 2, 6, 28), brass, { ...CU, pos: [0, y, 0], rot: [Math.PI / 2, 0, 0] }));
      const n = fine() ? 14 : 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        R.add(part(G.sphere(0.0085, 6, 5), dark, { ...CU, pos: [Math.sin(a) * (r + 0.008), y, Math.cos(a) * (r + 0.008)] }));
      }
    }
    // Глаз-линза в латунной оправе, заслонки-веки
    R.add(part(G.cyl(0.092, 0.1, 0.05, 20), brass, { ...CU, pos: [0, 0.02, 0.15], rot: [Math.PI / 2, 0, 0] }));
    R.add(part(G.cyl(0.072, 0.072, 0.052, 18), 0x241a16, { pos: [0, 0.02, 0.152], rot: [Math.PI / 2, 0, 0], outline: false }));
    const eye = new THREE.Mesh(G.sphere(0.062, 18, 12), toon(0xffc060, { emissive: 0xff9020, emissiveIntensity: 1, rough: 0.08 }));
    eye.position.set(0, 0.02, 0.158);
    eye.scale.z = 0.5;
    R.add(eye);
    const pupil = part(G.sphere(0.024, 12, 8), 0x5a1c08, { pos: [0, 0.02, 0.184], scale: [1, 1, 0.5], rough: 0.05, outline: false });
    R.add(pupil);
    const gl = new THREE.Mesh(G.sphere(0.011, 8, 6), glow(0xffffff, 0.95, false));
    gl.position.set(-0.022, 0.044, 0.19);
    R.add(gl);
    for (const s of [-1, 1]) {
      const l = bone(R, 0, 0.02, 0.15);
      l.add(part(cached(`botLid${s}`, () => new THREE.SphereGeometry(0.076, seg(16), seg(8), 0, Math.PI, s > 0 ? 0 : Math.PI / 2, Math.PI / 2).scale(1, 1, 0.68)), dark, { ...CU, side: THREE.DoubleSide }));
      this.lids.push(l);
    }
    // Брови-пластины и решётка рта
    for (const s of [-1, 1]) R.add(part(G.box(0.07, 0.016, 0.02), dark, { ...CU, pos: [s * 0.05, 0.128, 0.142], rot: [-0.5, 0, s * 0.2] }));
    for (let i = 0; i < 4; i++) R.add(part(G.box(0.011, 0.04, 0.012), 0x2a1c18, { pos: [-0.03 + i * 0.02, -0.112, 0.146], rot: [0.55, 0, 0], outline: false }));
    // Манометр сбоку, баки на спине, труба с колпаком, шестерня
    R.add(part(G.cyl(0.04, 0.04, 0.025, 16), brass, { ...CU, pos: [0.155, 0.01, 0.07], rot: [Math.PI / 2, 0, -1.1] }));
    const dial = part(G.cyl(0.032, 0.032, 0.027, 16), 0xf6efe0, { pos: [0.156, 0.01, 0.071], rot: [Math.PI / 2, 0, -1.1], outline: false });
    R.add(dial);
    this.needle.userData.anim = true;
    this.needle.position.set(0.17, 0.01, 0.078);
    this.needle.rotation.y = 1.1;
    this.needle.add(part(G.box(0.005, 0.026, 0.004), 0xc02020, { pos: [0, 0.01, 0], outline: false }));
    R.add(this.needle);
    for (const s of [-1, 1]) {
      R.add(part(G.capsule(0.046, 0.13), 0xb8683a, { ...CU, pos: [s * 0.062, 0.0, -0.165] }));
      R.add(part(G.torus(0.047, 0.007, Math.PI * 2, 5, 16), brass, { ...CU, pos: [s * 0.062, 0.03, -0.165], rot: [Math.PI / 2, 0, 0] }));
    }
    R.add(part(tube('botPipe', [[0.09, 0.09, -0.1], [0.125, 0.17, -0.12], [0.125, 0.26, -0.125]], 0.022, 0.022, 10, 12), steel, { ...CU }));
    R.add(part(G.cyl(0.034, 0.024, 0.03, 12), steel, { ...CU, pos: [0.125, 0.265, -0.125] }));
    this.gear.userData.anim = true;
    this.gear.position.set(-0.168, -0.005, 0.0);
    this.gear.add(part(G.cyl(0.055, 0.055, 0.018, 16), brass, { ...CU, rot: [0, 0, Math.PI / 2] }));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.gear.add(part(G.box(0.018, 0.022, 0.022), brass, { ...CU, pos: [0, Math.cos(a) * 0.06, Math.sin(a) * 0.06], rot: [a, 0, 0] }));
    }
    R.add(this.gear);
    // Винт
    R.add(part(G.cyl(0.018, 0.026, 0.07, 10), steel, { ...CU, pos: [0, 0.185, 0] }));
    this.rotor.userData.anim = true;
    this.rotor.position.y = 0.225;
    this.rotor.add(part(G.sphere(0.028, 12, 8), brass, { ...CU, scale: [1, 0.8, 1] }));
    const blade = plate('botBlade', [[0.02, -0.018], [0.1, -0.036], [0.24, -0.034], [0.275, -0.008], [0.27, 0.014], [0.18, 0.022], [0.02, 0.016]], 0.01, 0.003);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Group();
      b.rotation.y = (i / 3) * Math.PI * 2;
      b.add(part(blade, 0xc8783e, { ...CU, rot: [-Math.PI / 2 + 0.3, 0, 0] }));
      this.rotor.add(b);
    }
    R.add(this.rotor);
    // Руки: в правой молоток, в левой гаечный ключ
    for (const s of [-1, 1]) {
      R.add(part(G.sphere(0.036, 12, 8), brass, { ...CU, pos: [s * 0.172, -0.045, 0.045] }));
      const sh = bone(R, s * 0.185, -0.045, 0.045);
      sh.add(part(limb(0.018, 0.015, 0.1, 0, 8), steel, CU));
      const el = bone(sh, 0, -0.1, 0);
      el.add(part(G.sphere(0.022, 10, 8), brass, CU));
      el.add(part(limb(0.016, 0.014, 0.085, 0, 8), steel, CU));
      el.add(part(G.sphere(0.026, 10, 8), dark, { ...CU, pos: [0, -0.095, 0] }));
      const tool = new THREE.Group();
      tool.position.set(0, -0.095, 0);
      tool.rotation.x = Math.PI / 2;
      el.add(tool);
      if (s > 0) {
        tool.add(part(G.cyl(0.01, 0.012, 0.2, 8), 0x7a4a26, { pos: [0, 0.06, 0], outline: false }));
        tool.add(part(G.box(0.05, 0.052, 0.11), steel, { ...CU, pos: [0, 0.165, 0] }));
        tool.add(part(G.box(0.056, 0.058, 0.02), brass, { ...CU, pos: [0, 0.165, 0.045] }));
      } else {
        tool.add(part(G.box(0.022, 0.18, 0.014), steel, { ...CU, pos: [0, 0.06, 0] }));
        tool.add(part(G.torus(0.028, 0.012, Math.PI * 1.45, 6, 14), steel, { ...CU, pos: [0, 0.17, 0], rot: [0, 0, Math.PI * 0.5 + 0.86 + Math.PI * 0.05] }));
      }
      this.arms.push({ sh, el, s });
      // Короткие ножки с подошвами
      const lg = bone(R, s * 0.07, -0.165, 0);
      lg.add(part(limb(0.02, 0.016, 0.07, 0, 8), steel, CU));
      lg.add(part(G.halfSphere(0.036), dark, { ...CU, pos: [0, -0.09, 0.012], scale: [0.9, 0.8, 1.25] }));
      this.legs.push(lg);
    }
    bake(holder);
    this.blur = new THREE.Mesh(cached('botBlur', () => new THREE.RingGeometry(0.05, 0.285, seg(28)).rotateX(-Math.PI / 2)), glow(0xffd8a8, 0.13, false));
    this.blur.position.y = 0.232;
    R.add(this.blur);
    this.lens = halo(0xffa030, 0.5, 0.35);
    this.lens.position.set(0, 0.02, 0.23);
    R.add(this.lens);
    for (let i = 0; i < [0, 3, 5, 6][DETAIL.level]; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex(), color: 0xf0ece6, transparent: true, opacity: 0, depthWrite: false }));
      this.group.add(m);
      this.puffs.push({ m, p: i / 5, x: 0, z: 0 });
    }
  }

  update(root: THREE.Object3D, s: CompanionInput) {
    const { dt } = s;
    this.t += dt;
    const t = this.t;
    this.down += ((s.dead ? 1 : 0) - this.down) * damp(3, dt);
    this.work += ((s.cast < 0.9 && !s.dead ? 1 : 0) - this.work) * damp(8, dt);
    const { down, work } = this;
    const f = this.f;
    f.chase(root, 1.0, THREE.MathUtils.lerp(1.5 + Math.sin(t * 2.1) * 0.045 + Math.sin(t * 5.3) * 0.012, 0.27, down), -0.16, 5.5, dt);
    f.yaw += wrap(root.rotation.y - f.yaw) * damp(5, dt);
    f.place(root, this.group);
    // Наклон по скорости в своих осях, как у вертолёта
    const c = Math.cos(f.yaw);
    const sn = Math.sin(f.yaw);
    const vz = f.vel.x * sn + f.vel.z * c;
    const vx = f.vel.x * c - f.vel.z * sn;
    this.rig.rotation.x = THREE.MathUtils.clamp(vz * 0.075, -0.4, 0.5) + down * 0.25;
    this.rig.rotation.z = THREE.MathUtils.clamp(-vx * 0.075, -0.4, 0.4) + Math.sin(t * 1.7) * 0.04 * (1 - down) + down * 0.3;
    this.rig.rotation.y = Math.sin(t * 0.6) * 0.3 * (1 - work) * (1 - down);
    this.spin += dt * 24 * (1 - down);
    this.rotor.rotation.y = this.spin;
    this.blur.visible = down < 0.4;
    this.gear.rotation.x += dt * (2 + work * 10) * (1 - down);
    this.needle.rotation.z = -0.6 + work * 1.5 + Math.sin(t * 9) * 0.12;
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = 2 + Math.random() * 3.5;
    const sh = down > 0.5 ? 1 : this.blink < 0 ? Math.sin((-this.blink / 0.14) * Math.PI) : 0.0;
    this.lids[0].rotation.x = 1.25 * (1 - sh);
    this.lids[1].rotation.x = -1.25 * (1 - sh);
    this.lens.material.opacity = (0.3 + work * 0.25) * (1 - Math.max(sh, down));
    for (const A of this.arms) {
      // Хозяин стреляет — помощник стучит молотком и крутит ключ
      const hit = A.s > 0 ? Math.sin(t * 17) : Math.sin(t * 12 + 1);
      A.sh.rotation.x = -0.45 - work * (0.55 + hit * 0.45) + Math.sin(t * 2.1 + A.s) * 0.08 + down * 0.4;
      A.sh.rotation.z = A.s * (0.28 - down * 0.15);
      A.el.rotation.x = -0.85 - work * 0.35 * (1 + hit * 0.6) + Math.sin(t * 1.6 + A.s * 2) * 0.1 + down * 0.7;
    }
    this.legs.forEach((l, i) => (l.rotation.x = 0.25 + THREE.MathUtils.clamp(vz * 0.12, -0.5, 0.7) + Math.sin(t * 3 + i * 2) * 0.1));
    // Пар из трубы: клубы остаются позади
    for (const p of this.puffs) {
      p.p += dt * (0.7 + work * 0.8);
      if (p.p > 1) {
        p.p -= 1;
        p.x = f.pos.x;
        p.z = f.pos.z;
      }
      const k = p.p;
      const dx = (p.x - f.pos.x) * Math.min(1, k * 1.5);
      const dz = (p.z - f.pos.z) * Math.min(1, k * 1.5);
      p.m.position.set(0.125 + dx * c - dz * sn, 0.28 + k * 0.42, -0.125 + dx * sn + dz * c);
      p.m.scale.setScalar(0.08 + k * 0.24);
      p.m.material.opacity = Math.sin(Math.min(1, k * 1.3) * Math.PI) * 0.42 * (1 - down);
    }
  }

  dispose() {
    disposeSprites(this.group);
  }
}

// ------------------------------------------------------------------ выбор модели

const MAKE: Record<string, (icon: boolean) => Companion> = {
  hound: () => new Hound(),
  livingbook: () => new LivingBook(),
  falcon: () => new Falcon(),
  abyssaura: () => new AbyssAura(),
  ancestors: (icon) => new Ancestors(icon ? 1 : -1),
  bloodmoon: () => new BloodMoon(),
  copperbot: () => new CopperBot(),
  goldpig: () => new GoldPig(),
  roofcat: () => new RoofCat(),
  axolotl: () => new Axolotl(),
};

/** Спутник героя по шаблону предмета; icon — облегчённая постановка для иконки лавки. */
export class CompanionModel {
  readonly tpl: string;
  readonly group: THREE.Group;
  readonly icon: Companion['icon'];
  private c: Companion;
  constructor(tpl: string, icon = false) {
    this.tpl = tpl;
    this.c = MAKE[tpl](icon);
    this.group = this.c.group;
    this.icon = this.c.icon;
  }
  static has(tpl: string | undefined): boolean {
    return !!tpl && tpl in MAKE;
  }
  update(root: THREE.Object3D, s: CompanionInput) {
    this.c.update(root, s);
  }
  dispose() {
    this.group.removeFromParent();
    releaseBaked(this.group);
    this.c.dispose?.();
  }
}
